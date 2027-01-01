package steps

import (
	"context"
	"errors"
	"fmt"
	"os/exec"

	"github.com/birdtable/go-console/ptytest"
	"github.com/birdtable/go-proc/proc"

	"github.com/birdtable/rulebook/checkers/cli-driver/internal/casefile"
)

// atTerminal runs a program to its end with its stdin, stdout and stderr at a terminal of t's size, and types t's
// answers. The program is given a session of its own, as a piped step is, so the driver's own terminal is not its to
// open. An end that leaves nothing to record is an error: the deadline, more output than a run holds, a prompt that
// never came, and a terminal still held by a process that left the program's group. A process left in the group is
// killed when the program ends, and the step is recorded, also where that process held the terminal.
func atTerminal(ctx context.Context, program proc.Cmd, args []string, t casefile.Terminal) (Step, error) {
	ctx, cancel := context.WithTimeout(ctx, program.Timeout)
	defer cancel()
	cmd := exec.CommandContext(ctx, program.Path, args...)
	cmd.Dir, cmd.Env = program.Dir, program.Env
	ownSession(cmd)
	o := ptytest.Options{Cols: t.Cols, Rows: t.Rows, MaxOutput: program.MaxOutput}
	for _, a := range t.Answers {
		o.Steps = append(o.Steps, ptytest.Step{Await: a.Await, Send: a.Send})
	}
	ended, err := ptytest.Run(ctx, cmd, o)
	switch {
	case errors.Is(err, context.DeadlineExceeded):
		return Step{}, fmt.Errorf("the command did not end within %v: %w", program.Timeout, err)
	case err != nil:
		return Step{}, err
	case ended.ExitCode < 0:
		return Step{}, errors.New("the program ended with no exit code")
	}
	return Step{Args: args, Exit: ended.ExitCode, Terminal: &t, Stdout: ended.Output}, nil
}
