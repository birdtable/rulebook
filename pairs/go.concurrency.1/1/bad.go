package ledger

import "context"

// Load makes a context of its own.
func Load() error {
	ctx := context.Background()
	return ctx.Err()
}
