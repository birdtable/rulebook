// Package command runs a project's command and says how it ended.
package command

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"time"
)

// limit ends a command that hangs.
const limit = 30 * time.Minute

// Run runs argv to its end and answers its exit code. Its output goes to stderr. A command that cannot be started,
// runs over the limit or ends with no exit code is an error: it answered nothing.
func Run(ctx context.Context, argv []string) (int, error) {
	return run(ctx, argv, os.Stderr, os.Stderr)
}

// Output runs argv and answers what it printed to stdout. Any exit code but 0 is an error.
func Output(ctx context.Context, argv []string) ([]byte, error) {
	var said bytes.Buffer
	code, err := run(ctx, argv, &said, os.Stderr)
	if err == nil && code != 0 {
		err = fmt.Errorf("%q: exit %d", argv, code)
	}
	return said.Bytes(), err
}

// Combined runs argv and answers what it printed to stdout and stderr, in the order it printed. Any exit code but 0 is
// an error.
func Combined(ctx context.Context, argv []string) ([]byte, error) {
	var said bytes.Buffer
	code, err := run(ctx, argv, &said, &said)
	if err == nil && code != 0 {
		err = fmt.Errorf("%q: exit %d", argv, code)
	}
	return said.Bytes(), err
}

// Answered runs argv and answers what it printed to stdout, and its exit code.
func Answered(ctx context.Context, argv []string) ([]byte, int, error) {
	var said bytes.Buffer
	code, err := run(ctx, argv, &said, os.Stderr)
	return said.Bytes(), code, err
}

func run(ctx context.Context, argv []string, stdout, stderr io.Writer) (int, error) {
	if len(argv) == 0 {
		return 0, errors.New("an empty command")
	}
	ctx, cancel := context.WithTimeout(ctx, limit)
	defer cancel()
	cmd := exec.CommandContext(ctx, argv[0], argv[1:]...)
	cmd.Stdout, cmd.Stderr = stdout, stderr
	err := cmd.Run()
	if exit := (*exec.ExitError)(nil); errors.As(err, &exit) && exit.ExitCode() >= 0 && ctx.Err() == nil {
		return exit.ExitCode(), nil
	}
	if err != nil {
		return 0, fmt.Errorf("%q: %w", argv, err)
	}
	return 0, nil
}
