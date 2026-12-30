package ledger

import "syscall"

// Record records an entry.
func Record() {
	syscall.Umask(0o022)
}
