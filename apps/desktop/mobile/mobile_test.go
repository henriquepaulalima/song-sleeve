package mobile

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"testing"

	"github.com/henriquepaulalima/song-sleeve/desktop/internal/songsdir"
	"github.com/henriquepaulalima/song-sleeve/desktop/internal/vfs"
)

// fakePlatform keeps "saf:" documents in a temp folder, like the Java side keeps
// them in the granted tree, and credentials in memory.
type fakePlatform struct {
	mu     sync.Mutex
	events []string
	root   string
	vault  map[string]string
	// noFolder: the folder isn't chosen yet; documents answer ENOFOLDER.
	noFolder bool
}

func newFake(t *testing.T) *fakePlatform {
	t.Cleanup(func() { vfs.Use(vfs.OS{}) })
	return &fakePlatform{root: t.TempDir(), vault: map[string]string{}}
}

func (f *fakePlatform) path(name string) (string, error) {
	if f.noFolder && strings.HasPrefix(name, SleeveRoot) {
		return "", errors.New("ENOFOLDER the Song Sleeve folder isn't chosen")
	}
	rest, ok := strings.CutPrefix(name, SleeveRoot)
	if !ok {
		return "", errors.New("ENOENT not a document " + name)
	}
	return filepath.Join(f.root, filepath.FromSlash(rest)), nil
}

func errText(err error) error {
	switch {
	case err == nil:
		return nil
	case errors.Is(err, fs.ErrNotExist):
		return errors.New("ENOENT " + err.Error())
	}
	return err
}

func (f *fakePlatform) FileOpen(name string, write bool) (int64, error) {
	p, err := f.path(name)
	if err != nil {
		return 0, err
	}
	var file *os.File
	if write {
		file, err = os.Create(p)
	} else {
		file, err = os.Open(p)
	}
	if err != nil {
		return 0, errText(err)
	}
	defer file.Close()
	fd, err := syscall.Dup(int(file.Fd()))
	return int64(fd), err
}

func info(st fs.FileInfo) docInfo {
	return docInfo{N: st.Name(), Sz: st.Size(), Mt: st.ModTime().UnixMilli(), D: st.IsDir()}
}

func (f *fakePlatform) FileStat(name string) (string, error) {
	p, err := f.path(name)
	if err != nil {
		return "", err
	}
	st, err := os.Stat(p)
	if err != nil {
		return "", errText(err)
	}
	b, _ := json.Marshal(info(st))
	return string(b), nil
}

func (f *fakePlatform) FileList(name string) (string, error) {
	p, err := f.path(name)
	if err != nil {
		return "", err
	}
	entries, err := os.ReadDir(p)
	if err != nil {
		return "", errText(err)
	}
	out := []docInfo{}
	for _, e := range entries {
		st, _ := e.Info()
		out = append(out, info(st))
	}
	b, _ := json.Marshal(out)
	return string(b), nil
}

func (f *fakePlatform) FileMkdirs(name string) error {
	p, err := f.path(name)
	if err != nil {
		return err
	}
	return os.MkdirAll(p, 0o755)
}

func (f *fakePlatform) FileRename(from, to string) error {
	a, err := f.path(from)
	if err != nil {
		return err
	}
	b, err := f.path(to)
	if err != nil {
		return err
	}
	return errText(os.Rename(a, b))
}

func (f *fakePlatform) FileDelete(name string) error {
	p, err := f.path(name)
	if err != nil {
		return err
	}
	if _, err := os.Stat(p); err != nil {
		return errText(err)
	}
	return os.RemoveAll(p)
}

func (f *fakePlatform) FileCanonical(name string) string { return name }
func (f *fakePlatform) FolderLabel() string              { return "/storage/emulated/0/Song Sleeve" }
func (f *fakePlatform) Metered() bool                    { return false }
func (f *fakePlatform) FreeBytes() int64                 { return 64 << 30 }
func (f *fakePlatform) ReleaseImports()                  {}

func (f *fakePlatform) VaultGet(k string) (string, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.vault[k], nil
}

func (f *fakePlatform) VaultSet(k, v string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.vault[k] = v
	return nil
}

func (f *fakePlatform) VaultDelete(k string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	delete(f.vault, k)
	return nil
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
	c, err := Start(&Config{DataDir: t.TempDir(), APIBase: "http://127.0.0.1:1/api", Version: "0.1.0", Origin: origin}, newFake(t), key)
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
	if _, err := Start(&Config{DataDir: t.TempDir(), Origin: origin}, newFake(t), "short"); err == nil {
		t.Fatal("a short key was accepted")
	}
}

// The Songs folder works through the platform's documents: installs from
// app-private staging are copied in (a document tree is another file system),
// missing files read as fs.ErrNotExist, and the folder check sees the tree.
func TestSongsFolderThroughDocuments(t *testing.T) {
	f := newFake(t)
	vfs.Use(docFS{p: f})
	staging := t.TempDir()
	// Signed in before the folder setup: the account opens without its folder…
	f.noFolder = true
	d, err := songsdir.Open(SleeveRoot, "me@example.com", "acct-1", staging)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := d.Check(context.Background(), nil, songsdir.CheckOptions{}); !errors.Is(err, vfs.ErrNoFolder) {
		t.Fatalf("check before the folder is chosen: %v", err)
	}
	// …and once it's chosen, the account's folder is created when needed.
	f.noFolder = false
	body := []byte("not really audio, but bytes")
	sum := sha256.Sum256(body)
	e := songsdir.Expected{ContentID: "c1", FileName: "c1.mp3", Size: int64(len(body)), SHA256: hex.EncodeToString(sum[:])}
	tmp, err := d.TempFile()
	if err != nil {
		t.Fatal(err)
	}
	tmp.Write(body)
	tmp.Close()
	if err := d.Install(context.Background(), e, tmp.Name()); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(tmp.Name()); !errors.Is(err, fs.ErrNotExist) {
		t.Fatal("the staged file was left behind")
	}
	got, err := os.ReadFile(filepath.Join(f.root, "me@example.com", "c1.mp3"))
	if err != nil || string(got) != string(body) {
		t.Fatalf("installed file: %q %v", got, err)
	}
	r, err := d.OpenFile("c1.mp3")
	if err != nil {
		t.Fatal(err)
	}
	b, _ := io.ReadAll(r)
	r.Close()
	if string(b) != string(body) {
		t.Fatalf("read back %q", b)
	}
	if _, err := d.Stat("gone.mp3"); !errors.Is(err, fs.ErrNotExist) {
		t.Fatalf("missing file: %v", err)
	}
	// A file added by hand is removed; the installed one stays.
	os.WriteFile(filepath.Join(f.root, "me@example.com", "extra.txt"), []byte("x"), 0o644)
	rep, err := d.Check(context.Background(), []songsdir.Expected{e}, songsdir.CheckOptions{Mode: songsdir.Full, CaughtUp: true})
	if err != nil {
		t.Fatal(err)
	}
	if rep.Removed != 1 || len(rep.NeedsDownload) != 0 {
		t.Fatalf("check: %+v", rep)
	}
	if !vfs.Within(SleeveRoot+"/me@example.com/c1.mp3", SleeveRoot) || vfs.Within("/sdcard/Music/a.mp3", SleeveRoot) {
		t.Fatal("containment in the Song Sleeve tree")
	}
}
