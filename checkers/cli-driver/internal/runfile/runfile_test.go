package runfile_test

import (
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	"github.com/birdtable/rulebook/checkers/cli-driver/internal/casefile"
	"github.com/birdtable/rulebook/checkers/cli-driver/internal/runfile"
	"github.com/birdtable/rulebook/checkers/cli-driver/internal/steps"
)

const tree = "4b825dc642cb6eb9a060e54bf8d69288fbee4904"

func step(stdout string) steps.Step {
	return steps.Step{Tool: "shelf", Version: "1.0.0", Args: []string{"keep"}, Env: map[string]string{"TERM": "dumb", "CI": "1"}, Exit: 3, Stdout: []byte(stdout)}
}

// The whole text is held: a reader of the form refuses a key it does not know, and one that is missing.
func TestWriteGivesTheForm(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "runs", "keep-1")
	bare := steps.Step{Tool: "find", Version: "4.9.0"}
	if err := runfile.Write(dir, tree, []steps.Step{step("abc"), bare}); err != nil {
		t.Fatal(err)
	}
	// The digests are the published ones of "abc" and of no bytes at all.
	const abc = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
	const none = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
	want := `{"format":2,"tree":"` + tree + `","os":"` + runtime.GOOS + `","commands":[` +
		`{"tool":"shelf","version":"1.0.0","args":["keep"],"exit":3,"env":{"CI":"1","TERM":"dumb"},"outputs":[` +
		`{"name":"1.out","size":3,"sha256":"` + abc + `"},{"name":"1.err","size":0,"sha256":"` + none + `"}]},` +
		`{"tool":"find","version":"4.9.0","args":[],"exit":0,"env":{},"outputs":[` +
		`{"name":"2.out","size":0,"sha256":"` + none + `"},{"name":"2.err","size":0,"sha256":"` + none + `"}]}]}`
	for name, want := range map[string]string{"run.json": want, "1.out": "abc", "1.err": "", "2.out": "", "2.err": ""} {
		if got, err := os.ReadFile(filepath.Join(dir, name)); err != nil || string(got) != want {
			t.Errorf("%s holds\n%s\n%v, want\n%s", name, got, err, want)
		}
	}
	if held, err := os.ReadDir(dir); err != nil || len(held) != 5 {
		t.Errorf("the folder holds %v, %v; want run.json and four outputs", held, err)
	}
	if err := runfile.Write(dir, tree, nil); err == nil || !strings.Contains(err.Error(), "not empty") {
		t.Errorf("a second Write = %v, want a refusal of a folder that is not empty", err)
	}
}

func TestWriteSaysThatACommandRanAtATerminal(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "keep")
	at := step("abc")
	at.Terminal = &casefile.Terminal{Cols: 80, Rows: 24, Answers: []casefile.Answer{{Await: "a", Send: "b"}}}
	if err := runfile.Write(dir, tree, []steps.Step{at}); err != nil {
		t.Fatal(err)
	}
	const abc = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
	want := `{"format":2,"tree":"` + tree + `","os":"` + runtime.GOOS + `","commands":[` +
		`{"tool":"shelf","version":"1.0.0","args":["keep"],"exit":3,"env":{"CI":"1","TERM":"dumb"},` +
		`"terminal":{"cols":80,"rows":24,"streams":["stdin","stdout","stderr"]},"outputs":[` +
		`{"name":"1.out","size":3,"sha256":"` + abc + `"}]}]}`
	if got, err := os.ReadFile(filepath.Join(dir, "run.json")); err != nil || string(got) != want {
		t.Errorf("run.json holds\n%s\n%v, want\n%s", got, err, want)
	}
	if held, err := os.ReadDir(dir); err != nil || len(held) != 2 {
		t.Errorf("the folder holds %v, %v; want run.json and one output", held, err)
	}
}

func TestARunOverABoundIsNotWritten(t *testing.T) {
	const output = 16 << 20
	full := step(strings.Repeat("a", output))
	for name, tt := range map[string]struct {
		taken []steps.Step
		want  string
	}{
		"an output":   {[]steps.Step{step(strings.Repeat("a", output+1))}, "1.out holds"},
		"all outputs": {[]steps.Step{full, full, full, full, step("a")}, "the outputs and run.json hold"},
		// Four full outputs are the bound to the byte, and run.json is counted with them.
		"all outputs with run.json": {[]steps.Step{full, full, full, full}, "the outputs and run.json hold"},
		"run.json":                  {[]steps.Step{{Args: []string{strings.Repeat("a", 1<<20)}}}, "run.json holds"},
	} {
		t.Run(name, func(t *testing.T) {
			dir := filepath.Join(t.TempDir(), "over")
			if err := runfile.Write(dir, tree, tt.taken); err == nil || !strings.Contains(err.Error(), tt.want) {
				t.Errorf("Write = %v, want %q", err, tt.want)
			}
			if _, err := os.Lstat(dir); !errors.Is(err, fs.ErrNotExist) {
				t.Errorf("the folder is there after a refusal: %v", err)
			}
		})
	}
}

func TestFreeHoldsTheNameAndTheFolder(t *testing.T) {
	top := t.TempDir()
	for _, name := range []string{"keep", "keep-2", "com", "com10", "console", strings.Repeat("a", 64)} {
		if err := runfile.Free(filepath.Join(top, name)); err != nil {
			t.Errorf("Free(%q) = %v, want nil", name, err)
		}
	}
	for _, name := range []string{"Keep", "ke_ep", "keep.1", "con", "nul", "com1", "lpt0", strings.Repeat("a", 65)} {
		if err := runfile.Free(filepath.Join(top, name)); err == nil {
			t.Errorf("Free(%q) = nil, want a refusal of the name", name)
		}
	}
	if err := os.Mkdir(filepath.Join(top, "empty"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := runfile.Free(filepath.Join(top, "empty")); err != nil {
		t.Errorf("Free of an empty folder = %v, want nil", err)
	}
	if err := os.WriteFile(filepath.Join(top, "file"), nil, 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink("empty", filepath.Join(top, "link")); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"file", "link"} {
		if err := runfile.Free(filepath.Join(top, name)); err == nil || !strings.Contains(err.Error(), "no folder") {
			t.Errorf("Free of a %s = %v, want a refusal", name, err)
		}
	}
}
