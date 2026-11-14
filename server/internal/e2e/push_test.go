//go:build integration

package e2e

import (
	"context"
	"net/http"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/henriquepaulalima/song-sleeve/server/internal/push"
)

// recorder is a stand-in FCM: it records hints and reports some tokens as gone.
type recorder struct {
	mu    sync.Mutex
	sent  []string // "token kind"
	stale map[string]bool
}

func (r *recorder) Send(_ context.Context, token string, data map[string]string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.stale[token] {
		return push.ErrUnregistered
	}
	r.sent = append(r.sent, token+" "+data["k"])
	return nil
}

func (r *recorder) setStale(token string, stale bool) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.stale[token] = stale
}

func (r *recorder) take() []string {
	r.mu.Lock()
	defer r.mu.Unlock()
	out := r.sent
	r.sent = nil
	return out
}

func androidClient(t *testing.T, email string) (*client, string) {
	t.Helper()
	resetRateLimits(t)
	c := newClient(t, "android")
	r := c.do("POST", "/auth/register", map[string]any{
		"email": email, "password": testPassword, "accepted_terms": true, "terms_version": "2026-10-draft",
		"device": map[string]any{"installation_id": uuid.NewString(), "label": "Phone"},
	}, "")
	if r.Status == http.StatusConflict {
		r = c.do("POST", "/auth/login", map[string]any{"email": email, "password": testPassword,
			"device": map[string]any{"installation_id": uuid.NewString(), "label": "Phone"}}, "")
	}
	if r.Status/100 != 2 {
		t.Fatalf("sign in: %d %s", r.Status, r.Raw)
	}
	c.token = r.Body["token"].(string)
	me := expect(t, c.do("GET", "/me", nil, ""), 200)
	return c, me["device_id"].(string)
}

// A device registers its token; a burst of changes becomes one hint per device
// with a live session; a logout and a dead token stop the hints (§9.5, R-EVT-2).
func TestPushHints(t *testing.T) {
	email := uniqueEmail("push")
	phone, phoneDevice := androidClient(t, email)
	other := loginApp(t, email, testPassword)

	// Only the device itself registers its token, and only well-formed tokens.
	if r := other.do("PUT", "/me/devices/"+phoneDevice+"/push-registration", map[string]any{"token": "x"}, ""); r.Status != 404 {
		t.Fatalf("another device registered this one's token: %d", r.Status)
	}
	if r := phone.do("PUT", "/me/devices/"+phoneDevice+"/push-registration", map[string]any{"token": "bad token"}, ""); r.code() != "invalid_field" {
		t.Fatalf("a token with spaces was accepted: %s", r.Raw)
	}
	expect(t, phone.do("PUT", "/me/devices/"+phoneDevice+"/push-registration", map[string]any{"provider": "fcm", "token": "phone-token-1"}, ""), 204)
	// A rotated token replaces the old one.
	expect(t, phone.do("PUT", "/me/devices/"+phoneDevice+"/push-registration", map[string]any{"token": "phone-token-2"}, ""), 204)

	rec := &recorder{stale: map[string]bool{}}
	d := push.NewDispatcher(deps.Pool, rec)
	d.Delay = 300 * time.Millisecond
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	go d.Run(ctx)
	time.Sleep(300 * time.Millisecond) // LISTEN is up

	// Three changes from the other device: one hint.
	for _, name := range []string{"A", "B", "C"} {
		expect(t, other.mutate("POST", "/me/playlists", map[string]any{"name": "Push " + name}), 201)
	}
	waitFor(t, "a hint", 5*time.Second, func() bool {
		rec.mu.Lock()
		defer rec.mu.Unlock()
		return len(rec.sent) > 0
	})
	time.Sleep(500 * time.Millisecond)
	if got := rec.take(); len(got) != 1 || got[0] != "phone-token-2 changes" {
		t.Fatalf("hints: %v", got)
	}

	// A dead token is dropped.
	rec.setStale("phone-token-2", true)
	expect(t, other.mutate("POST", "/me/playlists", map[string]any{"name": "Push D"}), 201)
	waitFor(t, "the dead token removed", 5*time.Second, func() bool {
		var n int
		_ = deps.Pool.QueryRow(context.Background(), `SELECT count(*) FROM device_push_registrations WHERE device_id = $1`, phoneDevice).Scan(&n)
		return n == 0
	})

	// After a logout the device gets nothing.
	rec.setStale("phone-token-2", false)
	expect(t, phone.do("PUT", "/me/devices/"+phoneDevice+"/push-registration", map[string]any{"token": "phone-token-3"}, ""), 204)
	expect(t, phone.do("POST", "/auth/logout", nil, ""), 204)
	expect(t, other.mutate("POST", "/me/playlists", map[string]any{"name": "Push E"}), 201)
	time.Sleep(time.Second)
	if got := rec.take(); len(got) != 0 {
		t.Fatalf("a logged-out device got hints: %v", got)
	}
}
