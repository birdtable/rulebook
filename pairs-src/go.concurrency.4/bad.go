package stop

import (
	"context"
	"os"
	"os/signal"
	"syscall"
)

// Context ends on a signal, and the program also sends and names others.
func Context(parent context.Context) (context.Context, context.CancelFunc) {
	signal.Ignore(syscall.SIGHUP)
	if err := syscall.Kill(os.Getpid(), syscall.SIGTERM); err != nil {
		return parent, func() {}
	}
	return signal.NotifyContext(parent, syscall.SIGINT, syscall.SIGTERM)
}
