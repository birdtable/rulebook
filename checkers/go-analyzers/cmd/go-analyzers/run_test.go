package main

import (
	"io"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

// The rows are the go-vet plugin's own, so the two read the file alike.
func TestParsePlacedRefusesWhatThePluginRefuses(t *testing.T) {
	t.Parallel()
	for text, says := range map[string]string{
		``:                                    "an object is wanted",
		`{"flags": {"nodot": "1"}}`:           "no <analyzer>.<flag>",
		`{"flag": {}}`:                        "no key",
		`{}`:                                  "no flags key",
		`{"Flags": {}}`:                       "no key",
		`{"flags": {}, "flags": {}}`:          "given twice",
		`{"flags": {"a.b": "1", "a.b": "2"}}`: "given twice",
		`{"flags": {}} }`:                     "more than one value",
		`{"flags": {"a.b": "1"`:               "unexpected end of JSON",
		`{"flags": {"a.b": null}}`:            "null is not taken before",
		`{"flags": {"a.b": 1}}`:               "a string is wanted",
		`{"build": "-x", "flags": {}}`:        "not an import path",
	} {
		if _, err := parsePlaced(text); err == nil || !strings.Contains(err.Error(), says) {
			t.Errorf("%s: %v, want %q", text, err, says)
		}
	}
}

func TestParsePlacedGivesTheFlagsInOneOrder(t *testing.T) {
	t.Parallel()
	got, err := parsePlaced(`{"build": "example.test/b/cmd/one", "flags": {"z.b": "2", "a.c": "x,y"}}`)
	if err != nil || !slices.Equal(got, []string{"-a.c=x,y", "-z.b=2"}) {
		t.Errorf("%q %v", got, err)
	}
}

// tree is a folder with a go.mod and, unless flags is empty, its flags file.
func tree(t *testing.T, flags string) string {
	t.Helper()
	dir := t.TempDir()
	put(t, filepath.Join(dir, "go.mod"), "module example.com/m\n")
	if flags != "" {
		put(t, filepath.Join(dir, flagsFile), flags)
	}
	return dir
}

func put(t *testing.T, path, text string) {
	t.Helper()
	if err := os.WriteFile(path, []byte(text), 0o600); err != nil {
		t.Fatal(err)
	}
}

func TestVetArgsTakesTheFileBesideGoMod(t *testing.T) {
	t.Parallel()
	dir := tree(t, `{"flags": {"barego.owners": "x"}}`)
	got, err := vetArgs("self", dir, []string{"./..."})
	if want := []string{"vet", "-vettool=self", "-barego.owners=x", "./..."}; err != nil || !slices.Equal(got, want) {
		t.Errorf("%q %v, want %q", got, err, want)
	}
}

func TestVetArgsRefuses(t *testing.T) {
	t.Parallel()
	nested := filepath.Join(tree(t, `{"flags": {}}`), "nested")
	if err := os.Mkdir(nested, 0o750); err != nil {
		t.Fatal(err)
	}
	put(t, filepath.Join(nested, "go.mod"), "module example.com/nested\n")
	linked := tree(t, "")
	if err := os.Symlink(filepath.Join(tree(t, `{"flags": {}}`), flagsFile), filepath.Join(linked, flagsFile)); err != nil {
		t.Fatal(err)
	}
	good := tree(t, `{"flags": {}}`)
	for _, c := range []struct {
		dir  string
		args []string
		says string
	}{
		{nested, []string{"./..."}, "no go-analyzers.json beside go.mod"},
		{t.TempDir(), []string{"./..."}, "the folder that holds go.mod"},
		{linked, []string{"./..."}, "not a regular file"},
		{tree(t, strings.Repeat(" ", flagsBytes+1)), []string{"./..."}, "is over"},
		{tree(t, `{"flags": {"barego.owners": "x"`), []string{"./..."}, "does not read"},
		{tree(t, `{"flags": {"barego.nothing": "x"}}`), []string{"./..."}, "no analyzer has the flag"},
		{tree(t, `{"flags": {"nobody.owners": "x"}}`), []string{"./..."}, "no analyzer has the flag"},
		{good, []string{"-barego.owners=x", "./..."}, "no flag"},
		{good, []string{"--config", "f.json", "./..."}, "no flag"},
		{good, nil, "name the packages"},
	} {
		if _, err := vetArgs("self", c.dir, c.args); err == nil || !strings.Contains(err.Error(), c.says) {
			t.Errorf("%q: %v, want %q", c.args, err, c.says)
		}
	}
}

func TestNoPackageDriverIsStarted(t *testing.T) {
	t.Parallel()
	env := goCommand(nil, nil, nil).Env
	if len(env) == 0 || env[len(env)-1] != "GOPACKAGESDRIVER=off" {
		t.Errorf("the environment ends %q", env[max(0, len(env)-1):])
	}
}

func TestAskedTellsAPersonsCallFromGoVets(t *testing.T) {
	t.Parallel()
	for _, args := range [][]string{nil, {"help"}, {"-V=full"}, {"-flags"}, {"x/vet.cfg"}, {"-a.f=1", "x/vet.cfg"}} {
		if asked(args) {
			t.Errorf("%q is go vet's", args)
		}
	}
	for _, args := range [][]string{{"./..."}, {"--config", "f.json", "./..."}} {
		if !asked(args) {
			t.Errorf("%q is a person's", args)
		}
	}
}

func TestUnheldNamesEachRuleWhoseFlagIsNotGiven(t *testing.T) {
	t.Parallel()
	var words []string
	for _, n := range needs {
		if n.flag != "promptflag.prompts" && n.flag != "writehandle.handle" {
			words = append(words, "-"+n.flag+"=x")
		}
	}
	got := unheld(append(words, "-promptflag.prompts="))
	want := []string{
		"cli.environment.14 checked nothing: -promptflag.prompts is not set",
		"arch.ports.14 checked nothing: -writehandle.handle is not set",
	}
	if !slices.Equal(got, want) {
		t.Errorf("unheld gives %q, want %q", got, want)
	}
	if err := known(append(words, "-promptflag.prompts=", "-writehandle.handle=x")); err != nil {
		t.Errorf("a rule needs a flag nobody has: %v", err)
	}
}

func TestAnyPackageRefusesNoPackageAndOneThatDoesNotLoad(t *testing.T) {
	t.Parallel()
	for pattern, says := range map[string]string{
		"example.com/nothing/...":    "no package to vet",
		"example.com/does/not/exist": "list the packages",
	} {
		if err := anyPackage([]string{pattern}, io.Discard); err == nil || !strings.Contains(err.Error(), says) {
			t.Errorf("%s: %v, want %q", pattern, err, says)
		}
	}
}
