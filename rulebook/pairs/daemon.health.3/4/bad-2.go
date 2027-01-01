package probe

import (
	"context"
	"os/exec"
)

// Up opens a session, which keeps the machine awake.
func Up(ctx context.Context, host string) bool {
	return exec.CommandContext(ctx, "ssh", host, "true").Run() == nil
}
