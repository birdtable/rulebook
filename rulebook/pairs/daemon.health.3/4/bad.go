package probe

import (
	"context"
	"os/exec"
)

// Up reads the disk's health, which spins it up.
func Up(ctx context.Context, device string) bool {
	return exec.CommandContext(ctx, "smartctl", "-H", device).Run() == nil
}
