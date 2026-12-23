package runner

import (
	"context"
	"os/exec"
	"time"
)

const syncDeadline = time.Minute

// Sync runs rsync under a deadline.
func Sync(ctx context.Context, target string) error {
	ctx, cancel := context.WithTimeout(ctx, syncDeadline)
	defer cancel()
	return exec.CommandContext(ctx, "/usr/bin/rsync", "-a", "--", target).Run()
}
