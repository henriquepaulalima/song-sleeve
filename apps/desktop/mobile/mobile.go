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
	"github.com/henriquepaulalima/song-sleeve/desktop/internal/vfs"
)

// KeyHeader carries the per-launch key on every request.
const KeyHeader = "X-Song-Sleeve-Key"

// Platform is implemented in Java by the Capacitor plugin. gomobile binds flat
// interfaces, so the document (Files) and credential methods are listed here.
type Platform interface {
	// Emit forwards a shell event (catalog, account, progress, connection, …) to
	// the page; data is JSON.
	Emit(name, data string)
	// Confirm asks the user a yes/no question (the large-deletion prompt, §7.13)
	// and blocks until they answer.
	Confirm(title, message string) bool

	// Documents (see Files).
	FileOpen(name string, write bool) (int64, error)
	FileStat(name string) (string, error)
	FileList(name string) (string, error)
	FileMkdirs(name string) error
	FileRename(from, to string) error
	FileDelete(name string) error
	FileCanonical(name string) string
	// FolderLabel is where the Song Sleeve folder is, for people ("" until chosen).
	FolderLabel() string
	// Metered reports whether the network is metered (mobile data); FreeBytes is
	// the free space of the storage the folder is on. Android's download rules (D-30).
	Metered() bool
	FreeBytes() int64
	// ReleaseImports gives back the read grants of imported songs (the last
	// account left this device); the Song Sleeve folder's grant stays.
	ReleaseImports()

	// Credentials, encrypted with an Android Keystore key (§7.12). VaultGet returns
	// "" for a missing key.
	VaultGet(key string) (string, error)
	VaultSet(key, value string) error
	VaultDelete(key string) error
}

// vault adapts the platform's credential methods to creds.Vault.
type vault struct{ p Platform }

func (v vault) Get(k string) (string, error) { return v.p.VaultGet(k) }
func (v vault) Set(k, val string) error      { return v.p.VaultSet(k, val) }
func (v vault) Delete(k string) error        { return v.p.VaultDelete(k) }

// Config is what the app passes at start. gomobile binds it as a class.
type Config struct {
	DataDir string // app-private storage
	APIBase string // server API root, …/api
	Version string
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
	// The Song Sleeve folder is a document tree, imported songs are content URIs.
	vfs.Use(docFS{p: p})
	sh, err := shell.New(shell.Config{
		APIBase: c.APIBase, Version: c.Version, DataDir: c.DataDir, SleeveRoot: SleeveRoot,
		DeviceLabel: c.DeviceLabel, Platform: "android",
		Vault:          vault{p: p},
		FolderLabel:    p.FolderLabel,
		Metered:        p.Metered,
		FreeBytes:      p.FreeBytes,
		ReleaseImports: p.ReleaseImports,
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

// SetPushToken gives the core the device's FCM token ("" turns pushes off); it
// is registered for the signed-in account and after every sign-in.
func (c *Core) SetPushToken(token string) { c.sh.SetPushToken(token) }

// Reconcile runs one catch-up and waits for it, at most timeoutMs: the work a
// push or a scheduled background job asks for, with or without the UI (§7.10).
func (c *Core) Reconcile(timeoutMs int64) error {
	ctx, cancel := context.WithTimeout(context.Background(), time.Duration(timeoutMs)*time.Millisecond)
	defer cancel()
	return c.sh.ReconcileNow(ctx)
}

// NetworkChanged tells the core the network or the free storage changed, so
// downloads that waited for Wi-Fi or space can start.
func (c *Core) NetworkChanged() { c.sh.NetworkChanged() }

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
