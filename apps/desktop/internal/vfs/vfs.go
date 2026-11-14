// Package vfs is how the installed-app core reaches files that may live outside
// the plain file system: on Android the Song Sleeve folder is a SAF tree grant
// (names under "saf:") and imported songs are content:// URIs (§9.5); on the
// desktop every name is an ordinary path.
//
// Open and Create always return an *os.File: on Android the platform opens the
// document and hands over its file descriptor, so reading, seeking and hashing run
// at file speed. App-private files (databases, staging, state) keep using os.
package vfs

import (
	"errors"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"syscall"
)

// FS is a file system the core can use for the Songs folder and source files.
type FS interface {
	Open(name string) (*os.File, error)
	// Create creates or truncates a file for writing.
	Create(name string) (*os.File, error)
	Stat(name string) (fs.FileInfo, error)
	ReadDir(name string) ([]fs.FileInfo, error)
	MkdirAll(name string) error
	// Rename replaces to if it exists. Both names are in the same folder, except
	// on the plain file system.
	Rename(from, to string) error
	Remove(name string) error
	RemoveAll(name string) error
	// Canonical returns a comparable location for containment checks (symlinks
	// resolved, or a document's place in the Song Sleeve tree).
	Canonical(name string) string
}

var (
	mu      sync.RWMutex
	current FS = OS{}
)

// Use sets the file system for the whole process (the Android core, at start).
func Use(f FS) {
	mu.Lock()
	defer mu.Unlock()
	current = f
}

func get() FS {
	mu.RLock()
	defer mu.RUnlock()
	return current
}

func Open(name string) (*os.File, error)         { return get().Open(name) }
func Create(name string) (*os.File, error)       { return get().Create(name) }
func Stat(name string) (fs.FileInfo, error)      { return get().Stat(name) }
func ReadDir(name string) ([]fs.FileInfo, error) { return get().ReadDir(name) }
func MkdirAll(name string) error                 { return get().MkdirAll(name) }
func Rename(from, to string) error               { return get().Rename(from, to) }
func Remove(name string) error                   { return get().Remove(name) }
func RemoveAll(name string) error                { return get().RemoveAll(name) }
func Canonical(name string) string               { return get().Canonical(name) }

// ReadFile reads a whole (small) file.
func ReadFile(name string) ([]byte, error) {
	f, err := Open(name)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	return io.ReadAll(f)
}

// WriteFile writes a whole (small) file and syncs it.
func WriteFile(name string, data []byte) error {
	f, err := Create(name)
	if err != nil {
		return err
	}
	if _, err := f.Write(data); err != nil {
		f.Close()
		return err
	}
	_ = f.Sync()
	return f.Close()
}

// Within reports whether name is dir or inside it.
func Within(name, dir string) bool {
	root, p := Canonical(dir), Canonical(name)
	if strings.Contains(root, "://") || strings.Contains(p, "://") || strings.HasPrefix(root, "saf:") || strings.HasPrefix(p, "saf:") {
		root = strings.TrimSuffix(root, "/")
		return p == root || strings.HasPrefix(p, root+"/")
	}
	rel, err := filepath.Rel(root, p)
	return err == nil && rel != ".." && !strings.HasPrefix(rel, ".."+string(filepath.Separator))
}

// Move moves src (usually app-private staging) to dst atomically: a rename when
// both are on one file system, else a copy beside dst, synced, then a rename, so a
// crash never leaves a half-written dst. src is removed on success.
func Move(src, dst string) error {
	err := Rename(src, dst)
	if err == nil {
		return nil
	}
	if !errors.Is(err, syscall.EXDEV) && !errors.Is(err, ErrCrossDevice) {
		return err
	}
	in, err := Open(src)
	if err != nil {
		return err
	}
	defer in.Close()
	partial := filepath.Join(filepath.Dir(dst), "."+filepath.Base(dst)+".partial")
	out, err := Create(partial)
	if err != nil {
		return err
	}
	if _, err := io.Copy(out, in); err != nil {
		out.Close()
		Remove(partial)
		return err
	}
	if err := out.Sync(); err != nil {
		out.Close()
		Remove(partial)
		return err
	}
	if err := out.Close(); err != nil {
		Remove(partial)
		return err
	}
	if err := Rename(partial, dst); err != nil {
		Remove(partial)
		return err
	}
	in.Close()
	_ = Remove(src)
	return nil
}

// ErrNoFolder means the Song Sleeve folder isn't chosen yet (Android, before the
// folder setup); the account still opens and the folder is filled once chosen.
var ErrNoFolder = errors.New("song sleeve folder not chosen")

// ErrCrossDevice is returned by a Rename between two different file systems
// (the plain file system and a document tree); Move then copies.
var ErrCrossDevice = errors.New("rename across file systems")

// WalkFiles calls fn for every regular file under dir (dir itself if it is a
// file), skipping hidden folders and any folder skip reports true for.
func WalkFiles(dir string, skip func(name string) bool, fn func(name string, info fs.FileInfo)) {
	st, err := Stat(dir)
	if err != nil {
		return
	}
	if !st.IsDir() {
		fn(dir, st)
		return
	}
	var walk func(d string)
	walk = func(d string) {
		entries, err := ReadDir(d)
		if err != nil {
			return
		}
		for _, e := range entries {
			name := filepath.Join(d, e.Name())
			if e.IsDir() {
				if strings.HasPrefix(e.Name(), ".") || (skip != nil && skip(name)) {
					continue
				}
				walk(name)
				continue
			}
			if e.Mode().IsRegular() {
				fn(name, e)
			}
		}
	}
	walk(dir)
}

// OS is the plain file system.
type OS struct{}

func (OS) Open(name string) (*os.File, error)   { return os.Open(name) }
func (OS) Create(name string) (*os.File, error) { return os.Create(name) }
func (OS) Stat(name string) (fs.FileInfo, error) {
	return os.Stat(name)
}
func (OS) ReadDir(name string) ([]fs.FileInfo, error) {
	entries, err := os.ReadDir(name)
	if err != nil {
		return nil, err
	}
	out := make([]fs.FileInfo, 0, len(entries))
	for _, e := range entries {
		if info, err := e.Info(); err == nil {
			out = append(out, info)
		}
	}
	return out, nil
}
func (OS) MkdirAll(name string) error   { return os.MkdirAll(name, 0o755) }
func (OS) Rename(from, to string) error { return os.Rename(from, to) }
func (OS) Remove(name string) error     { return os.Remove(name) }
func (OS) RemoveAll(name string) error  { return os.RemoveAll(name) }
func (OS) Canonical(name string) string {
	abs, err := filepath.Abs(name)
	if err != nil {
		abs = name
	}
	if p, err := filepath.EvalSymlinks(abs); err == nil {
		return p
	}
	return abs
}
