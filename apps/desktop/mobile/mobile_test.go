package mobile

import (
	"encoding/json"
	"io"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"testing"
)

type fakePlatform struct {
	mu     sync.Mutex
	events []string
}

func (f *fakePlatform) Emit(name, data string) {
	f.mu.Lock()
	f.events = append(f.events, name+" "+data)
	f.mu.Unlock()
}

func (f *fakePlatform) Confirm(string, string) bool { return false }

const origin = "https://localhost"

func start(t *testing.T) (*Core, string) {
	t.Helper()
	key := strings.Repeat("k", 40)
	c, err := Start(&Config{DataDir: t.TempDir(), SleeveRoot: t.TempDir(), APIBase: "http://127.0.0.1:1/api", Version: "0.1.0", Origin: origin}, &fakePlatform{}, key)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(c.Stop)
	return c, "http://127.0.0.1:" + strconv.Itoa(c.Port())
}

func do(t *testing.T, method, url string, hdr map[string]string) *http.Response {
	t.Helper()
	req, _ := http.NewRequest(method, url, nil)
	for k, v := range hdr {
		req.Header.Set(k, v)
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { res.Body.Close() })
	return res
}

// The page reaches the shell with its key, from its own origin only.
func TestLoopbackAccess(t *testing.T) {
	c, base := start(t)
	key := c.key

	res := do(t, "GET", base+"/local/state", map[string]string{"Origin": origin, KeyHeader: key})
	if res.StatusCode != 200 || res.Header.Get("Access-Control-Allow-Origin") != origin {
		t.Fatalf("the page's request: %d %q", res.StatusCode, res.Header.Get("Access-Control-Allow-Origin"))
	}
	var st map[string]any
	b, _ := io.ReadAll(res.Body)
	if json.Unmarshal(b, &st) != nil || st["signed_in"] != false {
		t.Fatalf("state: %s", b)
	}
	if !strings.Contains(res.Header.Get("Access-Control-Expose-Headers"), "X-Song-Sleeve-Offline") {
		t.Fatal("the offline header isn't exposed to the page")
	}

	for name, hdr := range map[string]map[string]string{
		"no key":       {"Origin": origin},
		"wrong key":    {"Origin": origin, KeyHeader: strings.Repeat("x", 40)},
		"other origin": {"Origin": "https://evil.example", KeyHeader: key},
		"no origin":    {},
	} {
		if res := do(t, "GET", base+"/local/state", hdr); res.StatusCode != 403 {
			t.Errorf("%s: %d", name, res.StatusCode)
		}
	}

	// Preflight for the page's requests with the key and an Idempotency-Key.
	res = do(t, "OPTIONS", base+"/api/me/playlists", map[string]string{
		"Origin": origin, "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "content-type, idempotency-key, x-song-sleeve-key",
	})
	if res.StatusCode != 204 || !strings.Contains(res.Header.Get("Access-Control-Allow-Headers"), KeyHeader) {
		t.Fatalf("preflight: %d %q", res.StatusCode, res.Header.Get("Access-Control-Allow-Headers"))
	}
	if res := do(t, "OPTIONS", base+"/api/me", map[string]string{"Origin": "https://evil.example", "Access-Control-Request-Method": "GET"}); res.StatusCode != 403 {
		t.Fatalf("preflight from another origin: %d", res.StatusCode)
	}
}

func TestStartNeedsAStrongKey(t *testing.T) {
	if _, err := Start(&Config{DataDir: t.TempDir(), SleeveRoot: t.TempDir(), Origin: origin}, &fakePlatform{}, "short"); err == nil {
		t.Fatal("a short key was accepted")
	}
}
