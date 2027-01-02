package steps_test

import (
	"fmt"
	"maps"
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

// take is the steps of a case, by their number: the first is at 1.
func take(t *testing.T, c casefile.Case) []steps.Step {
	t.Helper()
	taken, err := steps.Take(t.Context(), shelf(t), c)
	if err != nil {
		t.Fatal(err)
	}
	if c.Steps == "" && len(taken) != 7 {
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

// The case's files are there before the first listing, the program meets them with their modes, and one nobody can
// read is in every listing.
func TestTheCasesFilesAreThereFromTheFirstStep(t *testing.T) {
	c := caseOf("config")
	c.Files = []casefile.File{{Path: "config/shelf", Content: "a note\n", Mode: "000"}}
	at := take(t, c)
	for _, i := range []int{1, 3, 5, 7} {
		if got := string(at[i].Stdout); !strings.HasSuffix(got, "  ./config/shelf\n") || strings.Count(got, "\n") != 1 {
			t.Errorf("listing %d is %q, want ./config/shelf alone", i, got)
		}
	}
	for _, i := range []int{2, 4, 6} {
		if got := string(at[i].Stdout); got != "0\n" {
			t.Errorf("step %d found the mode %q, want 0", i, got)
		}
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

// The program sees the driver's PATH, the variables of its folders and those of its case, and nothing else.
func TestTheEnvironmentIsTheCasesOwn(t *testing.T) {
	path := shelf(t)
	for _, name := range []string{"SHELF_TOKEN", "LANG", "CI", "COLUMNS", "CLICOLOR_FORCE", "NO_COLOR", "TERM"} {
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
	want := []string{
		"HOME", "PATH", "PWD", "TEMP", "TMP", "TMPDIR",
		"XDG_CACHE_HOME", "XDG_CONFIG_HOME", "XDG_DATA_HOME", "XDG_RUNTIME_DIR", "XDG_STATE_HOME",
	}
	if names := slices.Sorted(maps.Keys(none)); !slices.Equal(names, want) {
		t.Errorf("a case with no env gives the program %q, want %q", names, want)
	}
	if want := os.Getenv("PATH"); none["PATH"] != want {
		t.Errorf("PATH is %q, want the driver's %q", none["PATH"], want)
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

// A step that is ended, or that may have left a process running, gives no record, and the error names the step.
func TestAStepThatIsNotWholeIsAnError(t *testing.T) {
	for command, tt := range map[string]struct {
		seconds int
		want    string
	}{
		"hang":  {5, "reached its timeout"}, // the limit of find --version and the first listing too
		"flood": {60, "more than the output cap"},
		"leave": {60, "may have left a process running"},
	} {
		t.Run(command, func(t *testing.T) {
			c := caseOf(command)
			c.Seconds = tt.seconds
			taken, err := steps.Take(t.Context(), shelf(t), c)
			if err == nil || !strings.Contains(err.Error(), "step 2: ") || !strings.Contains(err.Error(), tt.want) {
				t.Errorf("Take = %v, want an error of step 2 that says %q", err, tt.want)
			}
			if taken != nil {
				t.Error("a case that cannot be recorded answered its steps")
			}
		})
	}
}
