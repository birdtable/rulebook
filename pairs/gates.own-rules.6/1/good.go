package gate

import (
	"context"
	"os/exec"
)

// Formatted runs the built program and reads its answer.
func Formatted(ctx context.Context, file string) bool {
	out, err := exec.CommandContext(ctx, "./bin/format", "--list", file).Output()
	return err == nil && len(out) == 0
}
