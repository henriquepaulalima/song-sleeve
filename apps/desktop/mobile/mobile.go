// Package mobile is the installed-app core for Android (§9.5), bound into an
// Android library with gomobile: the same shell as the desktop app (local songs,
// the Songs folder, sync, reconciliation, the listener), served to the app's
// webview on a loopback port instead of through Wails.
//
// Only the webview may call it: every request needs the per-launch key, which the
// native plugin hands to the page, and CORS admits only the page's own origin.
package mobile

import (
	"context"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"net"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/henriquepaulalima/song-sleeve/desktop/internal/shell"
)

// KeyHeader carries the per-launch key on every request.
const KeyHeader = "X-Song-Sleeve-Key"

// Platform is implemented in Kotlin by the Capacitor plugin.
type Platform interface {
	// Emit forwards a shell event (catalog, account, progress, connection, …) to
	// the page; data is JSON.
	Emit(name, data string)
	// Confirm asks the user a yes/no question (the large-deletion prompt, §7.13)
	// and blocks until they answer.
	Confirm(title, message string) bool
}

// Config is what the app passes at start. gomobile binds it as a class.
type Config struct {
	DataDir    string // app-private storage
	SleeveRoot string // the Song Sleeve folder
	APIBase    string // server API root, …/api
	Version    string
	// Origin is the page's origin, the only one CORS admits (Capacitor's
	// https://localhost).
	Origin      string
	DeviceLabel string
}

// Core is a running shell and its loopback server.
type Core struct {
	sh     *shell.Shell
	ln     net.Listener
	srv    *http.Server
	key    string
	origin string
}

// Start opens the shell and starts serving it to the webview.
func Start(c *Config, p Platform, key string) (*Core, error) {
	if c == nil || p == nil {
		return nil, errors.New("mobile: config and platform are required")
	}
	if len(key) < 32 {
		return nil, errors.New("mobile: the key must be at least 32 characters")
	}
	sh, err := shell.New(shell.Config{
		APIBase: c.APIBase, Version: c.Version, DataDir: c.DataDir, SleeveRoot: c.SleeveRoot,
		DeviceLabel: c.DeviceLabel, Platform: "android",
		// The Android Keystore adapter replaces this (M5 step 2); until then the
		// token is in a file only this app can read (app-private storage).
		FileCredentials: true,
		Hooks: shell.Hooks{
			Emit: func(name string, data any) {
				b, _ := json.Marshal(data)
				p.Emit(name, string(b))
			},
			Confirm: p.Confirm,
		},
	})
	if err != nil {
		return nil, err
	}
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		sh.Shutdown()
		return nil, err
	}
	core := &Core{sh: sh, ln: ln, key: key, origin: c.Origin}
	core.srv = &http.Server{Handler: core, ReadHeaderTimeout: 10 * time.Second}
	go func() { _ = core.srv.Serve(ln) }()
	sh.Restore(context.Background())
	return core, nil
}

// Port is the loopback port the page calls (http://127.0.0.1:Port).
func (c *Core) Port() int { return c.ln.Addr().(*net.TCPAddr).Port }

// Stop ends the server and the shell; running uploads resume at the next start.
func (c *Core) Stop() {
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	_ = c.srv.Shutdown(ctx)
	c.sh.Shutdown()
}

var allowHeaders = strings.Join([]string{"Content-Type", "Idempotency-Key", "X-Client-Platform", "X-Client-Version", "X-CSRF-Token", KeyHeader}, ", ")

var exposeHeaders = strings.Join([]string{shell.HeaderOffline, shell.HeaderUnknown, "Retry-After"}, ", ")

func (c *Core) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if o := r.Header.Get("Origin"); o != "" {
		if o != c.origin {
			http.Error(w, "forbidden", http.StatusForbidden)
			return
		}
		h := w.Header()
		h.Set("Access-Control-Allow-Origin", c.origin)
		h.Set("Vary", "Origin")
		h.Set("Access-Control-Expose-Headers", exposeHeaders)
		if r.Method == http.MethodOptions {
			h.Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE")
			h.Set("Access-Control-Allow-Headers", allowHeaders)
			h.Set("Access-Control-Max-Age", strconv.Itoa(600))
			w.WriteHeader(http.StatusNoContent)
			return
		}
	}
	if subtle.ConstantTimeCompare([]byte(r.Header.Get(KeyHeader)), []byte(c.key)) != 1 {
		http.Error(w, "forbidden", http.StatusForbidden)
		return
	}
	r.Header.Del(KeyHeader) // never forwarded to the server
	c.sh.ServeHTTP(w, r)
}
