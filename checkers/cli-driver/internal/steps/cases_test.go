package steps_test

import (
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/birdtable/rulebook/checkers/cli-driver/internal/casefile"
	"github.com/birdtable/rulebook/checkers/cli-driver/internal/steps"
)

// sideOf is the seven steps of one side of a rule's cases, as testdata/cases holds them.
func sideOf(t *testing.T, rule, side string) []steps.Step {
	t.Helper()
	text, err := os.ReadFile(filepath.Join("..", "..", "testdata", "cases", rule, side+".json"))
	if err != nil {
		t.Fatal(err)
	}
	c, err := casefile.Read(text)
	if err != nil {
		t.Fatal(err)
	}
	return take(t, c)
}

// A config that is to be refused: the holding side ends every run of the command with its reason, and the breaking
// side goes on as if the file were sound.
func TestTheConfigCasesTellTheSidesApart(t *testing.T) {
	for rule, reason := range map[string]string{
		"cli.config.2":  `unknown key "shelves"`,
		"cli.config.10": "permission denied",
		"cli.config.12": "chmod go-w",
	} {
		t.Run(rule, func(t *testing.T) {
			if rule == "cli.config.10" && os.Geteuid() == 0 {
				t.Skip("root reads a file of mode 000")
			}
			holds, breaks := sideOf(t, rule, "holds"), sideOf(t, rule, "breaks")
			for _, i := range []int{2, 4, 6} {
				if s := holds[i]; s.Exit == 0 || !strings.Contains(string(s.Stderr), reason) {
					t.Errorf("holds, step %d ended %d with %q, want a refusal that says %q", i, s.Exit, s.Stderr, reason)
				}
				if s := breaks[i]; s.Exit != 0 {
					t.Errorf("breaks, step %d ended %d with %q, want 0", i, s.Exit, s.Stderr)
				}
			}
		})
	}
}

// The note is there before the first step, the first --apply removes it and the second finds it gone.
func TestTheCasesOfAGoalThatAlreadyHolds(t *testing.T) {
	holds, breaks := sideOf(t, "cli.commands.6", "holds"), sideOf(t, "cli.commands.6", "breaks")
	if holds[4].Exit != 0 || holds[6].Exit != 0 {
		t.Errorf("holds: the two --apply runs ended %d and %d, want 0 and 0", holds[4].Exit, holds[6].Exit)
	}
	if breaks[4].Exit != 0 || breaks[6].Exit == 0 {
		t.Errorf("breaks: the two --apply runs ended %d and %d, want 0 and a failure", breaks[4].Exit, breaks[6].Exit)
	}
}

func TestTheCasesOfACommandThatNeedsAFile(t *testing.T) {
	for side, again := range map[string]bool{"holds": false, "breaks": true} {
		at := sideOf(t, "cli.commands.2", side)
		if slices.Equal(lines(at[3]), lines(at[5])) {
			t.Errorf("%s: the first --apply changed nothing", side)
		}
		if got := !slices.Equal(lines(at[5]), lines(at[7])); got != again {
			t.Errorf("%s: the second --apply changed the files: %v, want %v", side, got, again)
		}
	}
}
