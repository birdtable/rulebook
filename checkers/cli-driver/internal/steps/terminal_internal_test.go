package steps

import (
	"context"
	"errors"
	"runtime"
	"strings"
	"testing"
	"time"

	"github.com/birdtable/go-console/ptytest"
	"github.com/birdtable/go-proc/proc"
	"github.com/birdtable/go-testkit"

	"github.com/birdtable/rulebook/checkers/cli-driver/internal/casefile"
)

func atShelf(t *testing.T, limit time.Duration, maxOutput int) proc.Cmd {
	t.Helper()
	b := testkit.Build("internal/shelf")
	if b.Path() == "" {
		t.Fatal(b.Run().Stderr)
	}
	return proc.Cmd{Path: b.Path(), Dir: t.TempDir(), Env: []string{"TERM=xterm"}, Timeout: limit, MaxOutput: maxOutput}
}

var sized = casefile.Terminal{Cols: 80, Rows: 24}

// A program at a terminal writes both streams into one, and its exit code is its own.
func TestACommandAtATerminalIsRecordedAsOneStream(t *testing.T) {
	s, err := atTerminal(t.Context(), atShelf(t, time.Minute, MaxOutput), []string{"nothing-of-the-kind"}, sized)
	if err != nil {
		t.Fatal(err)
	}
	if s.Exit != 3 || !strings.Contains(string(s.Stdout), "no command") || s.Stderr != nil || s.Terminal == nil {
		t.Errorf("exit %d, terminal %v, stdout %q, stderr %q; want 3 and the words of stderr in stdout", s.Exit, s.Terminal, s.Stdout, s.Stderr)
	}
}

// The record states the size of the case's terminal, so that size is what the program has to find.
func TestACommandAtATerminalFindsItsSize(t *testing.T) {
	s, err := atTerminal(t.Context(), atShelf(t, time.Minute, MaxOutput), []string{"size"}, casefile.Terminal{Cols: 61, Rows: 23})
	if err != nil {
		t.Fatal(err)
	}
	if got := string(s.Stdout); got != "61 by 23\r\n" {
		t.Errorf("the program found %q, want 61 by 23", got)
	}
}

// The terminal a program is run at is not its controlling one. That /dev/tty does not open shows nothing of the
// caller's session where the tests have no terminal themselves, so the session is read too.
func TestACommandAtATerminalHasASessionOfItsOwn(t *testing.T) {
	tty, err := atTerminal(t.Context(), atShelf(t, time.Minute, MaxOutput), []string{"tty"}, sized)
	if err != nil {
		t.Fatal(err)
	}
	if got := string(tty.Stdout); got != "/dev/tty does not open\r\n" {
		t.Errorf("the program found %q, want that /dev/tty does not open", got)
	}
	if runtime.GOOS != "linux" {
		t.Skip("the session is read from /proc")
	}
	s, err := atTerminal(t.Context(), atShelf(t, time.Minute, MaxOutput), []string{"session"}, sized)
	if err != nil {
		t.Fatal(err)
	}
	if ids := strings.Fields(string(s.Stdout)); s.Exit != 0 || len(ids) != 2 || ids[0] != ids[1] {
		t.Errorf("exit %d and %q, want the process id twice", s.Exit, s.Stdout)
	}
}

// Unlike a piped step, a step at a terminal is recorded where the program left a process in its group.
func TestAProcessLeftInTheGroupAtATerminalIsRecorded(t *testing.T) {
	for _, command := range []string{"leave", "leave-holding"} {
		t.Run(command, func(t *testing.T) {
			s, err := atTerminal(t.Context(), atShelf(t, time.Minute, MaxOutput), []string{command}, sized)
			if err != nil || s.Exit != 0 {
				t.Errorf("step %+v, error %v; want a record with exit 0", s, err)
			}
		})
	}
}

// A run that shows nothing a judge may go by is not recorded: never a pass.
func TestARunAtATerminalThatIsNotJudged(t *testing.T) {
	unmet := sized
	unmet.Answers = []casefile.Answer{{Await: "a prompt that never comes", Send: "y\r"}}
	for name, c := range map[string]struct {
		command  string
		terminal casefile.Terminal
		limit    time.Duration
		output   int
		want     error
	}{
		"it does not end":                            {"hang", sized, time.Second, MaxOutput, context.DeadlineExceeded},
		"it ends on a signal":                        {"die", sized, time.Minute, MaxOutput, nil},
		"it writes over the limit":                   {"env", sized, time.Minute, 1, ptytest.ErrOutputLimit},
		"the prompt never comes":                     {"look", unmet, time.Minute, MaxOutput, ptytest.ErrAwait},
		"the prompt never comes and it does not end": {"hang", unmet, time.Second, MaxOutput, context.DeadlineExceeded},
	} {
		t.Run(name, func(t *testing.T) {
			s, err := atTerminal(t.Context(), atShelf(t, c.limit, c.output), []string{c.command}, c.terminal)
			if err == nil || c.want != nil && !errors.Is(err, c.want) || c.want == nil && !strings.Contains(err.Error(), "no exit code") {
				t.Errorf("step %+v, error %v; want %v", s, err, c.want)
			}
		})
	}
}
