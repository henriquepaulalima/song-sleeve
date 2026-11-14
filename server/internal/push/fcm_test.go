package push

import (
	"context"
	"crypto"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
)

// fakeGoogle stands in for the OAuth token endpoint and the FCM API.
type fakeGoogle struct {
	key      *rsa.PublicKey
	tokens   atomic.Int32
	messages chan map[string]any
	answer   func(token string) (int, string)
}

func (g *fakeGoogle) handler(t *testing.T) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("/token", func(w http.ResponseWriter, r *http.Request) {
		_ = r.ParseForm()
		if r.Form.Get("grant_type") != "urn:ietf:params:oauth:grant-type:jwt-bearer" {
			http.Error(w, "grant", 400)
			return
		}
		parts := strings.Split(r.Form.Get("assertion"), ".")
		if len(parts) != 3 {
			http.Error(w, "jwt", 400)
			return
		}
		sig, _ := base64.RawURLEncoding.DecodeString(parts[2])
		sum := sha256.Sum256([]byte(parts[0] + "." + parts[1]))
		if rsa.VerifyPKCS1v15(g.key, crypto.SHA256, sum[:], sig) != nil {
			http.Error(w, "signature", 401)
			return
		}
		claims, _ := base64.RawURLEncoding.DecodeString(parts[1])
		var c map[string]any
		_ = json.Unmarshal(claims, &c)
		if c["iss"] != "push@test.iam.gserviceaccount.com" || c["scope"] != "https://www.googleapis.com/auth/firebase.messaging" {
			http.Error(w, "claims", 401)
			return
		}
		g.tokens.Add(1)
		_ = json.NewEncoder(w).Encode(map[string]any{"access_token": "access-1", "expires_in": 3600})
	})
	mux.HandleFunc("/v1/projects/song-sleeve-test/messages:send", func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer access-1" {
			http.Error(w, "auth", 401)
			return
		}
		body, _ := io.ReadAll(r.Body)
		var m map[string]any
		_ = json.Unmarshal(body, &m)
		g.messages <- m
		msg := m["message"].(map[string]any)
		code, text := g.answer(msg["token"].(string))
		w.WriteHeader(code)
		_, _ = io.WriteString(w, text)
	})
	return mux
}

func newTestFCM(t *testing.T) (*FCM, *fakeGoogle) {
	t.Helper()
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	der, _ := x509.MarshalPKCS8PrivateKey(key)
	g := &fakeGoogle{key: &key.PublicKey, messages: make(chan map[string]any, 10), answer: func(string) (int, string) { return 200, `{"name":"x"}` }}
	srv := httptest.NewServer(g.handler(t))
	t.Cleanup(srv.Close)
	sa, _ := json.Marshal(map[string]string{
		"type":         "service_account",
		"project_id":   "song-sleeve-test",
		"client_email": "push@test.iam.gserviceaccount.com",
		"private_key":  string(pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: der})),
		"token_uri":    srv.URL + "/token",
	})
	path := filepath.Join(t.TempDir(), "key.json")
	if err := os.WriteFile(path, sa, 0o600); err != nil {
		t.Fatal(err)
	}
	f, err := NewFCM(path)
	if err != nil {
		t.Fatal(err)
	}
	f.endpoint = srv.URL
	return f, g
}

// A hint is a normal-priority data message with only its kind, collapsing with
// earlier ones; the access token is minted once and reused.
func TestFCMSendsAHint(t *testing.T) {
	f, g := newTestFCM(t)
	ctx := context.Background()
	for range 2 {
		if err := f.Send(ctx, "device-token", map[string]string{"k": "changes"}); err != nil {
			t.Fatal(err)
		}
	}
	m := (<-g.messages)["message"].(map[string]any)
	if m["token"] != "device-token" {
		t.Fatalf("token: %v", m["token"])
	}
	data := m["data"].(map[string]any)
	if len(data) != 1 || data["k"] != "changes" {
		t.Fatalf("a hint carries only its kind (R-EVT-2): %v", data)
	}
	android := m["android"].(map[string]any)
	if android["priority"] != "NORMAL" || android["collapse_key"] != "changes" {
		t.Fatalf("android options: %v", android)
	}
	if n := g.tokens.Load(); n != 1 {
		t.Fatalf("%d access tokens minted, want 1", n)
	}
}

// A token that no longer reaches an app is reported, so its registration goes.
func TestFCMUnregisteredToken(t *testing.T) {
	f, g := newTestFCM(t)
	g.answer = func(string) (int, string) {
		return 404, `{"error":{"status":"NOT_FOUND","details":[{"errorCode":"UNREGISTERED"}]}}`
	}
	if err := f.Send(context.Background(), "gone", map[string]string{"k": "changes"}); !errors.Is(err, ErrUnregistered) {
		t.Fatalf("want ErrUnregistered, got %v", err)
	}
	g.answer = func(string) (int, string) { return 500, `{}` }
	if err := f.Send(context.Background(), "x", map[string]string{"k": "changes"}); err == nil || errors.Is(err, ErrUnregistered) {
		t.Fatalf("a server error isn't an unregistered token: %v", err)
	}
}

func TestNewFCMRejectsOtherFiles(t *testing.T) {
	path := filepath.Join(t.TempDir(), "x.json")
	_ = os.WriteFile(path, []byte(`{"project_id":"p"}`), 0o600)
	if _, err := NewFCM(path); err == nil {
		t.Fatal("a file without a key was accepted")
	}
}
