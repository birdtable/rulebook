package ledger

import "context"

// Load takes the context from its caller.
func Load(ctx context.Context) error {
	return ctx.Err()
}
