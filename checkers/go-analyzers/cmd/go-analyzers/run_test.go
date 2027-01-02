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
		``:                                 "an object is wanted",
		`{"flag": {}}`:                     "no key",
		`{"Flags": {}}`:                    "no key",
		`{"On": []}`:                       "no key",
		`{}`:                               "no on key",
		`{"flags": {}}`:                    "no on key",
		`{"on": ["aa"]}`:                   "no flags key",
		`{"on": [], "flags": {}}`:          "on is empty",
		`{"on": null, "flags": {}}`:        "a list is wanted",
		`{"on": "a", "flags": {}}`:         "a list is wanted",
		`{"on": [1], "flags": {}}`:         "a string is wanted",
		`{"on": [null], "flags": {}}`:      "a string is wanted",
		`{"on": ["a.b"], "flags": {}}`:     "no analyzer's name",
		`{"on": [""], "flags": {}}`:        "no analyzer's name",
		`{"on": ["n"], "flags": {}}`:       "is a flag of go vet",
		`{"on": ["vettool"], "flags": {}}`: "is a flag of go vet",
		`{"on": ["aa"], "flags": {"toolexec.b": "1"}}`:     "is a flag of go vet",
		`{"on": ["aa", "aa"], "flags": {}}`:                "given twice",
		`{"on": ["aa"], "on": ["aa"]}`:                     "given twice",
		`{"on": ["aa"], "flags": {}, "flags": {}}`:         "given twice",
		`{"on": ["aa"], "flags": {"aa.b":"1","aa.b":"2"}}`: "given twice",
		`{"on": ["aa"], "flags": {"nodot": "1"}}`:          "no <analyzer>.<flag>",
		`{"on": ["aa"], "flags": {"b.c": "1"}}`:            "is not in on",
		`{"on": ["aa"], "flags": {"aa.b": null}}`:          "a string is wanted",
		`{"on": ["aa"], "flags": {"aa.b": 1}}`:             "a string is wanted",
		`{"on": ["aa"], "flags": {"aa.b": "1"`:             "unexpected end of JSON",
		`{"on": ["aa"], "flags": {}} }`:                    "more than one value",
		`{"on": ["all"], "flags": {}}`:                     "is a flag of go vet",
		`{"on": ["source"], "flags": {}}`:                  "is a flag of go vet",
		`{"on": ["debug-actiongraph"], "flags": {}}`:       "is a flag of go vet",
		`{"on": ["debug-runtime-trace"], "flags": {}}`:     "is a flag of go vet",
		`{"on": ["debug-trace"], "flags": {}}`:             "is a flag of go vet",
		`{"on": ["aa"], "flags": {"aa.b": ""}}`:            "is empty",
		`{"build": "-x", "on": ["aa"], "flags": {}}`:       "not an import path",
	} {
		if _, err := parsePlaced(text); err == nil || !strings.Contains(err.Error(), says) {
			t.Errorf("%s: %v, want %q", text, err, says)
		}
	}
}

func TestParsePlacedGivesTheAnalyzersAndTheFlagsInOneOrder(t *testing.T) {
	t.Parallel()
	got, err := parsePlaced(`{"build": "example.test/b/cmd/one", "on": ["zz", "aa"], "flags": {"zz.b": "2", "aa.c": "x,y"}}`)
	if want := []string{"-aa=true", "-zz=true", "-aa.c=x,y", "-zz.b=2"}; err != nil || !slices.Equal(got, want) {
		t.Errorf("%q %v, want %q", got, err, want)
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

// one is a file that turns one analyzer on, with no flag.
const one = `{"on": ["barego"], "flags": {}}`

func TestVetArgsTakesTheFileBesideGoMod(t *testing.T) {
	t.Parallel()
	dir := tree(t, `{"on": ["barego"], "flags": {"barego.owners": "x"}}`)
	got, err := vetArgs("self", dir, []string{"./..."})
	want := []string{"vet", "-vettool=self", "-barego=true", "-barego.owners=x", "./..."}
	if err != nil || !slices.Equal(got, want) {
		t.Errorf("%q %v, want %q", got, err, want)
	}
}

// --config names the file, from the folder of the run or by its whole path, and
// the file beside go.mod is then not read.
func TestVetArgsTakesTheFileThatConfigNames(t *testing.T) {
	t.Parallel()
	dir := tree(t, `not read`)
	put(t, filepath.Join(dir, "other.json"), one)
	want := []string{"vet", "-vettool=self", "-barego=true", "./..."}
	for _, name := range []string{"other.json", filepath.Join(dir, "other.json")} {
		got, err := vetArgs("self", dir, []string{"--config", name, "./..."})
		if err != nil || !slices.Equal(got, want) {
			t.Errorf("%q %v, want %q", got, err, want)
		}
	}
}

func TestVetArgsRefuses(t *testing.T) {
	t.Parallel()
	nested := filepath.Join(tree(t, one), "nested")
	if err := os.Mkdir(nested, 0o750); err != nil {
		t.Fatal(err)
	}
	put(t, filepath.Join(nested, "go.mod"), "module example.com/nested\n")
	linked := tree(t, "")
	if err := os.Symlink(filepath.Join(tree(t, one), flagsFile), filepath.Join(linked, flagsFile)); err != nil {
		t.Fatal(err)
	}
	good := tree(t, one)
	for _, c := range []struct {
		dir  string
		args []string
		says string
	}{
		{nested, []string{"./..."}, "no go-analyzers.json beside go.mod"},
		{t.TempDir(), []string{"./..."}, "the folder that holds go.mod"},
		{linked, []string{"./..."}, "not a regular file"},
		{linked, []string{"--config", flagsFile, "./..."}, "not a regular file"},
		{tree(t, strings.Repeat(" ", flagsBytes+1)), []string{"./..."}, "is over"},
		{tree(t, `{"on": ["barego"], "flags": {"barego.owners": "x"`), []string{"./..."}, "does not read"},
		{tree(t, `{"on": ["barego"], "flags": {"barego.nothing": "x"}}`), []string{"./..."}, "no analyzer has the flag"},
		{tree(t, `{"on": ["nobody"], "flags": {}}`), []string{"./..."}, "no analyzer is named"},
		{tree(t, `{"on": ["nobody"], "flags": {"nobody.owners": "x"}}`), []string{"./..."}, "no analyzer"},
		{good, []string{"-barego.owners=x", "./..."}, "no flag"},
		{good, []string{"./...", "--config", flagsFile}, "no flag"},
		{good, []string{"--config"}, "name the file"},
		{good, []string{"--config", "--config", "./..."}, "name the file"},
		{good, []string{"--config", "none.json", "./..."}, "none.json"},
		{good, []string{"--config", flagsFile}, "name the packages"},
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
		analyzer, _, _ := strings.Cut(n.flag, ".")
		words = append(words, "-"+analyzer+"=true")
		if n.flag != "promptflag.prompts" && n.flag != "terminalquery.rendering" && n.flag != "writehandle.handle" {
			words = append(words, "-"+n.flag+"=x")
		}
	}
	got := unheld(append(words, "-promptflag.prompts="))
	want := []string{
		"cli.environment.14 checked nothing: -promptflag.prompts is not set",
		"cli.environment.3 checked nothing: -terminalquery.rendering is not set",
		"arch.ports.14 checked nothing: -writehandle.handle is not set",
	}
	if !slices.Equal(got, want) {
		t.Errorf("unheld gives %q, want %q", got, want)
	}
	if off := unheld([]string{"-noassert=true"}); len(off) != 0 {
		t.Errorf("an analyzer that is off is named: %q", off)
	}
	if err := known(append(words, "-promptflag.prompts=", "-terminalquery.rendering=x", "-writehandle.handle=x")); err != nil {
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
