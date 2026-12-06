package ledger

import (
	"syscall"
)

func Check() int {
	return syscall.Getpid()
}
