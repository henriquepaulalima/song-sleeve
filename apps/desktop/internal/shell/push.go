package shell

import (
	"context"
	"errors"
	"log/slog"
	"time"

	"github.com/henriquepaulalima/song-sleeve/desktop/internal/api"
)

// Push hints (Android, §9.5). The platform hands the shell its push token; the
// shell registers it for the signed-in account and again after every sign-in, so
// the server can wake this device when changes are available. A push only leads
// to Reconcile: hints are never data (R-EVT-2).

// SetPushToken remembers the device's push token ("" turns pushes off) and
// registers it for the current account.
func (s *Shell) SetPushToken(token string) {
	s.mu.Lock()
	changed := s.pushToken != token
	s.pushToken = token
	s.mu.Unlock()
	if a := s.current(); a != nil && changed {
		go s.registerPush(a)
	}
}

// registerPush sends the token for the account's device. Failures are left for
// the next sign-in or start: until then the device catches up on open and resume.
func (s *Shell) registerPush(a *account) {
	s.mu.Lock()
	token := s.pushToken
	s.mu.Unlock()
	me := a.Me()
	if me.DeviceID == "" {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	path := "/me/devices/" + me.DeviceID + "/push-registration"
	var err error
	if token == "" {
		err = s.client.Do(ctx, "DELETE", path, nil, nil)
	} else {
		err = s.client.Do(ctx, "PUT", path, map[string]string{"provider": "fcm", "token": token}, nil)
	}
	if err != nil && !errors.Is(err, api.ErrConnection) {
		slog.Warn("push registration", "err", err)
	}
}

// ReconcileNow runs one reconciliation for the signed-in account and waits for
// it (a push or a scheduled job with no UI open). It shares the coordinator's
// lock, so it never runs alongside the app's own reconciliation (R-DEV-1).
func (s *Shell) ReconcileNow(ctx context.Context) error {
	a := s.current()
	if a == nil {
		return nil
	}
	err := a.dev.Reconcile(ctx)
	switch {
	case err == nil:
		s.setOnline(true)
	case errors.Is(err, api.ErrConnection):
		s.setOnline(false)
	case api.Code(err) == "unauthenticated":
		s.sessionEnded(a.id)
		return nil
	case api.Code(err) == "account_deleted":
		s.purgeAccount(ctx, a.id)
		return nil
	}
	return err
}
