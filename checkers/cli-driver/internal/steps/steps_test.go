package steps_test

import (
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/birdtable/go-testkit"

	"github.com/birdtable/rulebook/checkers/cli-driver/internal/casefile"
	"github.com/birdtable/rulebook/checkers/cli-driver/internal/steps"
)

func TestMain(m *testing.M) {
	code, err := testkit.Main(m)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		code = max(code, 1)
	}
	os.Exit(code)
}

// shelf is the fixture program's path.
func shelf(t *testing.T) string {
	t.Helper()
	b := testkit.Build("internal/shelf")
	if b.Path() == "" {
		t.Fatal(b.Run().Stderr)
	}
	return b.Path()
}

func caseOf(command string) casefile.Case {
	return casefile.Case{Format: 1, Tool: "shelf", Version: "1.0.0", Args: []string{command}, Seconds: 60}
}

// take is the seven steps of a case, by their number: the first is at 1.
func take(t *testing.T, c casefile.Case) []steps.Step {
	t.Helper()
	taken, err := steps.Take(t.Context(), shelf(t), c)
	if err != nil {
		t.Fatal(err)
	}
	if len(taken) != 7 {
		t.Fatalf("%d steps, want 7", len(taken))
	}
	return append([]steps.Step{{}}, taken...)
}

// lines is a listing's lines in one order, as find gives them in the folder's own.
func lines(s steps.Step) []string {
	return slices.Sorted(strings.Lines(string(s.Stdout)))
}

func TestTheSevenStepsAreTheOnesAsked(t *testing.T) {
	at := take(t, caseOf("keep"))
	list := []string{".", "-type", "f", "-exec", "sha256sum", "{}", "+"}
	for i, want := range [][]string{1: list, 2: {"keep"}, 3: list, 4: {"keep", "--apply"}, 5: list, 6: {"keep", "--apply"}, 7: list} {
		if i == 0 {
			continue
		}
		tool := "find"
		if i%2 == 0 {
			tool = "shelf"
		}
		if at[i].Tool != tool || !slices.Equal(at[i].Args, want) || at[i].Exit != 0 || !casefile.IsVersion(at[i].Version) {
			t.Errorf("step %d is %s %s %q with exit %d, want %s %q with exit 0", i, at[i].Tool, at[i].Version, at[i].Args, at[i].Exit, tool, want)
		}
	}
	// The SHA-256 of "a note\n" is sha256sum's own, and the path is from the case's top folder.
	if got := string(at[5].Stdout); !strings.HasSuffix(got, "  ./work/shelf.txt\n") || strings.Count(got, "\n") != 1 {
		t.Errorf("the listing after the first --apply is %q, want ./work/shelf.txt alone", got)
	}
}

// The listings are what a judge compares: 1 with 3 for the plain run, 3 with 5 for the first --apply and 5 with 7 for
// the second.
func TestTheListingsTellTheFormsApart(t *testing.T) {
	for command, want := range map[string]struct{ plain, first, second bool }{
		"keep":        {false, true, false},
		"append":      {false, true, true},
		"append-home": {false, true, true},
		"eager":       {true, false, false},
		"look":        {false, false, false},
	} {
		t.Run(command, func(t *testing.T) {
			at := take(t, caseOf(command))
			for _, pair := range []struct {
				name     string
				from, to int
				want     bool
			}{{"the plain run", 1, 3, want.plain}, {"the first --apply", 3, 5, want.first}, {"the second --apply", 5, 7, want.second}} {
				if got := !slices.Equal(lines(at[pair.from]), lines(at[pair.to])); got != pair.want {
					t.Errorf("%s changed the files: %v, want %v\n%s", pair.name, got, pair.want, at[pair.to].Stdout)
				}
			}
		})
	}
}

func TestAStepIsKeptAsTheProgramWroteIt(t *testing.T) {
	at := take(t, caseOf("keep"))
	for i, want := range map[int]string{2: "would write a note\n", 4: "wrote a note\n", 6: "nothing to do\n"} {
		if got := string(at[i].Stdout); got != want {
			t.Errorf("step %d wrote %q, want %q", i, got, want)
		}
	}
	at = take(t, caseOf("no-such-command"))
	for _, i := range []int{2, 4, 6} {
		if s := at[i]; s.Exit != 3 || !strings.Contains(string(s.Stderr), "no command") || len(s.Stdout) != 0 {
			t.Errorf("step %d of a failing command is %+v, want exit 3 and its own stderr", i, s)
		}
	}
}

// The program sees the variables of its case and of its folders, and none that the driver was started with.
func TestTheEnvironmentIsTheCasesOwn(t *testing.T) {
	path := shelf(t)
	names := []string{"CI", "COLUMNS", "CLICOLOR_FORCE", "NO_COLOR", "TERM"}
	for _, name := range append([]string{"SHELF_TOKEN"}, names...) {
		t.Setenv(name, "from-the-driver")
	}
	seen := func(env map[string]string) map[string]string {
		c := caseOf("env")
		c.Env = env
		taken, err := steps.Take(t.Context(), path, c)
		if err != nil {
			t.Fatal(err)
		}
		got := map[string]string{}
		for line := range strings.Lines(string(taken[1].Stdout)) {
			name, value, _ := strings.Cut(strings.TrimSuffix(line, "\n"), "=")
			got[name] = value
		}
		return got
	}

	none := seen(nil)
	for _, name := range append([]string{"SHELF_TOKEN"}, names...) {
		if value, ok := none[name]; ok {
			t.Errorf("%s is %q in a run of a case that does not set it", name, value)
		}
	}
	top := filepath.Dir(none["PWD"])
	for _, name := range []string{"HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME", "TMPDIR"} {
		if none["PWD"] == "" || filepath.Dir(none[name]) != top {
			t.Errorf("%s is %q, want a folder of %q", name, none[name], top)
		}
	}

	given := map[string]string{"CI": "1", "COLUMNS": "80", "CLICOLOR_FORCE": "1", "NO_COLOR": "1", "TERM": "dumb"}
	got := seen(given)
	for name, want := range given {
		if got[name] != want {
			t.Errorf("%s is %q, want the case's %q", name, got[name], want)
		}
	}
}

func TestAListingThatFailsIsAnError(t *testing.T) {
	taken, err := steps.Take(t.Context(), shelf(t), caseOf("lock"))
	if err == nil || !strings.Contains(err.Error(), "step 5: the listing ended with exit 1") {
		t.Errorf("Take = %v, want the listing after the first --apply to fail", err)
	}
	if taken != nil {
		t.Error("a case that cannot be recorded answered its steps")
	}
}

// The folder the program left cannot be written to and holds a link to the root, which is not the driver's to change.
func TestAReadOnlyFolderIsRemovedWithTheRest(t *testing.T) {
	top := t.TempDir()
	t.Setenv("TMPDIR", top)
	at := take(t, caseOf("seal"))
	if got := string(at[7].Stdout); !strings.Contains(got, "  ./work/box/shelf.txt\n") {
		t.Errorf("the last listing is %q, want the note in the sealed folder", got)
	}
	if left, err := filepath.Glob(filepath.Join(top, "cli-driver-*")); err != nil || len(left) != 0 {
		t.Errorf("the driver left %q, %v", left, err)
	}
}

func TestAStepPastItsDeadlineIsAnError(t *testing.T) {
	c := caseOf("hang")
	c.Seconds = 1
	_, err := steps.Take(t.Context(), shelf(t), c)
	if err == nil || !strings.Contains(err.Error(), "step 2: ") || !strings.Contains(err.Error(), "context ended") {
		t.Errorf("Take = %v, want step 2 ended at its deadline", err)
	}
}
