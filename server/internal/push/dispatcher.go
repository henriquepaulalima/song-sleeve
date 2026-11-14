package push

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/henriquepaulalima/song-sleeve/server/internal/events"
)

// Kinds of hint that wake a device. Sync progress isn't one: it only matters to
// an app that is open, which has the event stream.
var wakeKinds = map[string]bool{"changes": true, "account_deleted": true}

// Dispatcher turns account hints into pushes. It listens to the same NOTIFY
// channel as the event stream (one connection per worker process), waits a
// moment so a burst of changes (a whole playlist, a batch sync) becomes one push
// per device, and sends to every device of the account with a live session. A
// missed or repeated push is harmless: the device just catches up (§7.10).
type Dispatcher struct {
	pool   *pgxpool.Pool
	sender Sender
	// Delay coalesces a burst of hints into one push.
	Delay time.Duration

	mu      sync.Mutex
	pending map[uuid.UUID]map[string]bool
}

func NewDispatcher(pool *pgxpool.Pool, sender Sender) *Dispatcher {
	return &Dispatcher{pool: pool, sender: sender, Delay: 3 * time.Second, pending: map[uuid.UUID]map[string]bool{}}
}

// Run listens until ctx ends, reconnecting with backoff.
func (d *Dispatcher) Run(ctx context.Context) {
	backoff := time.Second
	for ctx.Err() == nil {
		err := d.listen(ctx)
		if ctx.Err() != nil {
			return
		}
		slog.Warn("push listener disconnected", "error", err)
		select {
		case <-ctx.Done():
			return
		case <-time.After(backoff):
		}
		if backoff < 30*time.Second {
			backoff *= 2
		}
	}
}

func (d *Dispatcher) listen(ctx context.Context) error {
	conn, err := d.pool.Acquire(ctx)
	if err != nil {
		return err
	}
	defer conn.Release()
	if _, err := conn.Exec(ctx, "LISTEN "+events.Channel); err != nil {
		return err
	}
	for {
		n, err := conn.Conn().WaitForNotification(ctx)
		if err != nil {
			return err
		}
		var msg events.Notification
		if json.Unmarshal([]byte(n.Payload), &msg) != nil {
			continue
		}
		d.Hint(ctx, msg.User, msg.Kind)
	}
}

// Hint schedules a push of kind to the user's devices after the delay; more hints
// meanwhile join it.
func (d *Dispatcher) Hint(ctx context.Context, user uuid.UUID, kind string) {
	if !wakeKinds[kind] {
		return
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	if kinds, ok := d.pending[user]; ok {
		kinds[kind] = true
		return
	}
	d.pending[user] = map[string]bool{kind: true}
	time.AfterFunc(d.Delay, func() {
		d.mu.Lock()
		kinds := d.pending[user]
		delete(d.pending, user)
		d.mu.Unlock()
		if ctx.Err() != nil {
			return
		}
		send, cancel := context.WithTimeout(context.WithoutCancel(ctx), time.Minute)
		defer cancel()
		d.flush(send, user, kinds)
	})
}

// flush sends one push per kind to every registered device with a live session,
// and drops tokens that no longer reach an app.
func (d *Dispatcher) flush(ctx context.Context, user uuid.UUID, kinds map[string]bool) {
	rows, err := d.pool.Query(ctx, `
		SELECT r.device_id, r.token
		FROM device_push_registrations r
		JOIN user_sessions s ON s.id = r.session_id
		WHERE r.user_id = $1 AND s.revoked_at IS NULL AND s.expires_at > now()`, user)
	if err != nil {
		slog.Warn("push: registrations", "error", err)
		return
	}
	type target struct {
		device uuid.UUID
		token  string
	}
	var targets []target
	for rows.Next() {
		var t target
		if rows.Scan(&t.device, &t.token) == nil {
			targets = append(targets, t)
		}
	}
	rows.Close()
	for _, t := range targets {
		// account_deleted first: a device that gets both should purge, not sync.
		for _, kind := range []string{"account_deleted", "changes"} {
			if !kinds[kind] {
				continue
			}
			err := d.sender.Send(ctx, t.token, map[string]string{"k": kind})
			if errors.Is(err, ErrUnregistered) {
				_, _ = d.pool.Exec(ctx, `DELETE FROM device_push_registrations WHERE device_id = $1 AND token = $2`, t.device, t.token)
				break
			}
			if err != nil {
				// Not retried: the device catches up on its next open or resume.
				slog.Warn("push: send failed", "error", err)
			}
		}
	}
}

// Start runs a dispatcher in the background when a key file is configured; the
// worker process calls it. Without a key, apps rely on open and resume (§7.10).
func Start(ctx context.Context, pool *pgxpool.Pool, keyFile string) {
	if keyFile == "" {
		slog.Info("push hints off: FCM_CREDENTIALS_FILE is not set")
		return
	}
	fcm, err := NewFCM(keyFile)
	if err != nil {
		slog.Error("push hints off", "error", err)
		return
	}
	slog.Info("push hints on", "project", fcm.ProjectID())
	go NewDispatcher(pool, fcm).Run(ctx)
}
