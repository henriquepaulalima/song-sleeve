package mobile

import (
	"encoding/json"
	"errors"
	"io/fs"
	"os"
	"path"
	"strings"
	"time"

	"github.com/henriquepaulalima/song-sleeve/desktop/internal/vfs"
)

// SleeveRoot names the Song Sleeve folder (the SAF tree the user granted) in the
// core's file layer; "saf:/a/b" is the document a/b inside it.
const SleeveRoot = "saf:"

// Files is the platform's document access (§9.5), implemented in Java with the
// Storage Access Framework. Names are "saf:" paths or content:// URIs. Errors carry
// ENOENT (missing), EACCES (no permission) or ENOFOLDER (no folder chosen yet).
type Files interface {
	// FileOpen opens a document and returns a file descriptor the core then owns.
	// write creates the document if needed and truncates it.
	FileOpen(name string, write bool) (int64, error)
	// FileStat returns {"name","size","mtime","dir"} as JSON (mtime in ms).
	FileStat(name string) (string, error)
	// FileList returns a JSON array of FileStat objects for a folder's children.
	FileList(name string) (string, error)
	FileMkdirs(name string) error
	// FileRename renames (or moves) a document, replacing the target.
	FileRename(from, to string) error
	// FileDelete deletes a document, folders recursively.
	FileDelete(name string) error
	// FileCanonical returns "saf:/…" for a document inside the Song Sleeve tree,
	// else the name itself.
	FileCanonical(name string) string
}

// docFS sends "saf:" names and content:// URIs to the platform and every other
// (app-private) path to the plain file system.
type docFS struct {
	p Files
}

func isDoc(name string) bool {
	return strings.HasPrefix(name, SleeveRoot) || strings.Contains(name, "://")
}

// mapErr turns the platform's error text into the fs errors the core checks for.
func mapErr(op, name string, err error) error {
	if err == nil {
		return nil
	}
	msg := err.Error()
	switch {
	case strings.Contains(msg, "ENOFOLDER"):
		return &fs.PathError{Op: op, Path: name, Err: vfs.ErrNoFolder}
	case strings.Contains(msg, "ENOENT"):
		return &fs.PathError{Op: op, Path: name, Err: fs.ErrNotExist}
	case strings.Contains(msg, "EACCES"):
		return &fs.PathError{Op: op, Path: name, Err: fs.ErrPermission}
	}
	return &fs.PathError{Op: op, Path: name, Err: err}
}

func (d docFS) open(name string, write bool) (*os.File, error) {
	fd, err := d.p.FileOpen(name, write)
	if err != nil {
		return nil, mapErr("open", name, err)
	}
	return os.NewFile(uintptr(fd), name), nil
}

func (d docFS) Open(name string) (*os.File, error) {
	if !isDoc(name) {
		return os.Open(name)
	}
	return d.open(name, false)
}

func (d docFS) Create(name string) (*os.File, error) {
	if !isDoc(name) {
		return os.Create(name)
	}
	return d.open(name, true)
}

type docInfo struct {
	N  string `json:"name"`
	Sz int64  `json:"size"`
	Mt int64  `json:"mtime"`
	D  bool   `json:"dir"`
}

func (i docInfo) Name() string       { return i.N }
func (i docInfo) Size() int64        { return i.Sz }
func (i docInfo) ModTime() time.Time { return time.UnixMilli(i.Mt) }
func (i docInfo) IsDir() bool        { return i.D }
func (i docInfo) Sys() any           { return nil }
func (i docInfo) Mode() fs.FileMode {
	if i.D {
		return fs.ModeDir | 0o755
	}
	return 0o644
}

func (d docFS) Stat(name string) (fs.FileInfo, error) {
	if !isDoc(name) {
		return os.Stat(name)
	}
	raw, err := d.p.FileStat(name)
	if err != nil {
		return nil, mapErr("stat", name, err)
	}
	var i docInfo
	if err := json.Unmarshal([]byte(raw), &i); err != nil {
		return nil, &fs.PathError{Op: "stat", Path: name, Err: err}
	}
	return i, nil
}

func (d docFS) ReadDir(name string) ([]fs.FileInfo, error) {
	if !isDoc(name) {
		return vfs.OS{}.ReadDir(name)
	}
	raw, err := d.p.FileList(name)
	if err != nil {
		return nil, mapErr("readdir", name, err)
	}
	var list []docInfo
	if err := json.Unmarshal([]byte(raw), &list); err != nil {
		return nil, &fs.PathError{Op: "readdir", Path: name, Err: err}
	}
	out := make([]fs.FileInfo, len(list))
	for i, x := range list {
		out[i] = x
	}
	return out, nil
}

func (d docFS) MkdirAll(name string) error {
	if !isDoc(name) {
		return os.MkdirAll(name, 0o755)
	}
	return mapErr("mkdir", name, d.p.FileMkdirs(name))
}

func (d docFS) Rename(from, to string) error {
	switch {
	case !isDoc(from) && !isDoc(to):
		return os.Rename(from, to)
	case isDoc(from) != isDoc(to):
		return vfs.ErrCrossDevice
	}
	return mapErr("rename", from, d.p.FileRename(from, to))
}

func (d docFS) Remove(name string) error {
	if !isDoc(name) {
		return os.Remove(name)
	}
	return mapErr("remove", name, d.p.FileDelete(name))
}

func (d docFS) RemoveAll(name string) error {
	if !isDoc(name) {
		return os.RemoveAll(name)
	}
	if err := d.Remove(name); err != nil && !errors.Is(err, fs.ErrNotExist) {
		return err
	}
	return nil
}

func (d docFS) Canonical(name string) string {
	if !isDoc(name) {
		return vfs.OS{}.Canonical(name)
	}
	if strings.HasPrefix(name, SleeveRoot) {
		return SleeveRoot + path.Clean("/"+strings.TrimPrefix(name, SleeveRoot))
	}
	return d.p.FileCanonical(name)
}
