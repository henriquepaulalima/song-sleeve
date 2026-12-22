package shell

import (
	"context"
	"errors"
	"log/slog"
	"time"

	"github.com/henriquepaulalima/song-sleeve/desktop/internal/api"
)

// Android pieces of the shell: push hints and the download rules.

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

// Android's download rules (D-30) --------------------------------------------

// minFreeBytes is the free storage below which downloads pause.
const minFreeBytes = 1 << 30

// downloadGate tells the device whether a download may start now. When it can't,
// the platform hears why ("downloads_waiting"), so it can wake the app once
// Wi-Fi or space is back even if the app is closed.
func (s *Shell) downloadGate() string {
	reason := ""
	if s.cfg.Metered != nil && s.cfg.Metered() {
		s.mu.Lock()
		allowed := s.st.MobileData
		s.mu.Unlock()
		if !allowed {
			reason = "waiting_wifi"
		}
	}
	if reason == "" && s.cfg.FreeBytes != nil && s.cfg.FreeBytes() < minFreeBytes {
		reason = "low_storage"
	}
	if reason != "" {
		s.emit("downloads_waiting", map[string]string{"reason": reason})
	}
	return reason
}

// setMobileData saves the setting; turning it on starts waiting downloads.
func (s *Shell) setMobileData(on bool) error {
	s.mu.Lock()
	s.st.MobileData = on
	err := s.saveState()
	s.mu.Unlock()
	if err == nil && on {
		s.NetworkChanged()
	}
	return err
}

// NetworkChanged is called by the platform when the network or the storage
// changes: downloads that waited may run now.
func (s *Shell) NetworkChanged() {
	if a := s.current(); a != nil {
		a.reconcileSoon()
	}
}

// releaseImportsIfLast gives back the access grants to imported songs once the
// last account left this device: no local song needs them any more. With
// another account still here they stay, since it may use the same files.
func (s *Shell) releaseImportsIfLast() {
	if s.cfg.ReleaseImports == nil {
		return
	}
	s.mu.Lock()
	last := len(s.st.Known) == 0
	s.mu.Unlock()
	if last {
		s.cfg.ReleaseImports()
	}
}
