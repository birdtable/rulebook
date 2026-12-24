package ledger

import "syscall"

func narrow() { syscall.Umask(0o077) }
