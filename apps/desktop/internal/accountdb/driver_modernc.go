//go:build !android && !sqlite_cgo

package accountdb

import _ "modernc.org/sqlite"

// The pure-Go SQLite (desktop): no C toolchain, and Windows builds cross-compile.
const driverName = "sqlite"

func dsn(path string) string {
	return "file:" + path + "?_pragma=foreign_keys(1)&_pragma=journal_mode(WAL)&_pragma=busy_timeout(5000)&_pragma=synchronous(NORMAL)"
}
