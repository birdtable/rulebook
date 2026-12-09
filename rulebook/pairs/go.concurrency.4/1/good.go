package stop

import (
	"context"
	"os"
	"os/signal"
	"syscall"
)

// Context ends when the program is interrupted or the system asks it to stop.
func Context(parent context.Context) (context.Context, context.CancelFunc) {
	return signal.NotifyContext(parent, os.Interrupt, syscall.SIGTERM)
}
