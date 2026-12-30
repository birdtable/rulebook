package steps_test

import (
	"os"
	"path/filepath"
	"slices"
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
