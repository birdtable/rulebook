// Package command runs a project's command and says how it ended.
package command

import (
	"context"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"time"
)

// limit ends a command that hangs.
const limit = 30 * time.Minute

// Run runs argv to its end and answers its exit code. Its output goes to stderr. A command that cannot be started,
// runs over the limit or ends with no exit code is an error: it answered nothing.
func Run(ctx context.Context, argv []string) (int, error) {
	if len(argv) == 0 {
		return 0, errors.New("an empty command")
	}
	ctx, cancel := context.WithTimeout(ctx, limit)
	defer cancel()
	cmd := exec.CommandContext(ctx, argv[0], argv[1:]...)
	cmd.Stdout, cmd.Stderr = os.Stderr, os.Stderr
	err := cmd.Run()
	if exit := (*exec.ExitError)(nil); errors.As(err, &exit) && exit.ExitCode() >= 0 && ctx.Err() == nil {
		return exit.ExitCode(), nil
	}
	if err != nil {
		return 0, fmt.Errorf("%q: %w", argv, err)
	}
	return 0, nil
}
