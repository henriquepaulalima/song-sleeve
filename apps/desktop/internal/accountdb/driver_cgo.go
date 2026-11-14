//go:build android || sqlite_cgo

package accountdb

import _ "github.com/mattn/go-sqlite3"

// The C SQLite, built against the platform's libc. On Android the pure-Go one
// can't be used: on x86_64 its libc makes legacy syscalls (open, lstat, …) that
// Android's seccomp filter kills. The sqlite_cgo tag runs the same code on the
// desktop, so the test suite covers this driver too.
const driverName = "sqlite3"

func dsn(path string) string {
	return "file:" + path + "?_foreign_keys=1&_journal_mode=WAL&_busy_timeout=5000&_synchronous=NORMAL"
}
