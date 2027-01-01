package probe

import (
	"context"
	"os/exec"
)

// Up reads the disk's health only while the disk spins.
func Up(ctx context.Context, device string) bool {
	return exec.CommandContext(ctx, "smartctl", "-n", "standby", "-H", device).Run() == nil
}

// Read starts the reader with the words its caller chose.
func Read(ctx context.Context, words []string) bool {
	return exec.CommandContext(ctx, "smartctl", words...).Run() == nil
}
