package main

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"os/exec"
	"slices"
	"strings"
	"testing"
	"testing/fstest"
)

const (
	linkedFile = "linked.txt"
	ownModule  = "github.com/birdtable/rulebook/checkers/cli-driver"
)

func TestLinkedIsWhatTheListDeclares(t *testing.T) {
	cmd := exec.Command("go", "list", "-deps", "-f",
		"{{if not .Standard}}{{.ImportPath}} {{.Module.Path}}{{end}}", ".")
	// The driver runs on Linux, so the list is of what it links there.
	cmd.Env = []string{"GOOS=linux", "GOPROXY=off", "GOWORK=off", "GOTOOLCHAIN=local", "GOFLAGS=-mod=readonly"}
	for _, name := range []string{"PATH", "HOME", "GOCACHE", "GOMODCACHE", "GOPATH", "TMPDIR"} {
		if value, ok := os.LookupEnv(name); ok {
			cmd.Env = append(cmd.Env, name+"="+value)
		}
	}
	out, err := cmd.Output()
	if err != nil {
		var exit *exec.ExitError
		if errors.As(err, &exit) {
			t.Fatalf("go list -deps: %v\n%s", err, exit.Stderr)
		}
		t.Fatalf("go list -deps: %v", err)
	}
	for _, problem := range unlisted(os.DirFS("."), string(out)) {
		t.Error(problem)
	}
}

// unlisted says how the list in fsys and the closure differ. closure holds a
// line "<import path> <module path>" for each package the program links.
func unlisted(fsys fs.FS, closure string) []string {
	text, err := fs.ReadFile(fsys, linkedFile)
	if err != nil {
		return []string{fmt.Sprintf("no list of what the program may link: %v", err)}
	}
	var problems []string
	listed := map[string]bool{}
	for line := range strings.Lines(string(text)) {
		fields := strings.Fields(line)
		if len(fields) == 0 || strings.HasPrefix(fields[0], "#") {
			continue
		}
		switch {
		case fields[0] == "package" && len(fields) == 2:
		case fields[0] == "module" && len(fields) > 2:
		default:
			problems = append(problems, fmt.Sprintf("%s: not \"package <path>\" or \"module <path> <what it serves>\": %s",
				linkedFile, strings.TrimSpace(line)))
			continue
		}
		listed[fields[0]+" "+fields[1]] = true
	}
	if len(listed) == 0 {
		return append(problems, linkedFile+" lists nothing, so nothing was checked")
	}

	linked := map[string]bool{}
	for line := range strings.Lines(closure) {
		fields := strings.Fields(line)
		if len(fields) != 2 {
			continue
		}
		path, module := fields[0], fields[1]
		switch {
		case module != ownModule:
			linked["module "+module] = true
		case path != ownModule+"/cmd/cli-driver":
			linked["package "+strings.TrimPrefix(path, ownModule+"/")] = true
		}
	}
	if len(linked) == 0 {
		return append(problems, "go list named no linked package, so nothing was checked")
	}

	for entry := range linked {
		if !listed[entry] {
			problems = append(problems, fmt.Sprintf("the program links %s, which %s does not list", entry, linkedFile))
		}
	}
	for entry := range listed {
		if !linked[entry] {
			problems = append(problems, fmt.Sprintf("%s lists %s, which the program no longer links", linkedFile, entry))
		}
	}
	slices.Sort(problems)
	return problems
}

func TestLinkedListIsRed(t *testing.T) {
	closure := ownModule + "/cmd/cli-driver " + ownModule + "\n" +
		ownModule + "/internal/a " + ownModule + "\n" +
		"example.com/dep/sub example.com/dep\n"
	const whole = "package internal/a\nmodule example.com/dep a thing\n"
	for _, c := range []struct{ name, list, want string }{
		{"whole", "# note\n\n" + whole, ""},
		{"empty", "# only a note\n", "lists nothing"},
		{"a package left out", "module example.com/dep a thing\n", "links package internal/a, which"},
		{"a module left out", "package internal/a\n", "links module example.com/dep, which"},
		{"one too many", whole + "module example.com/gone a thing\n", "lists module example.com/gone, which"},
		{"no purpose", "package internal/a\nmodule example.com/dep\n", "what it serves"},
	} {
		t.Run(c.name, func(t *testing.T) {
			got := strings.Join(unlisted(fstest.MapFS{linkedFile: {Data: []byte(c.list)}}, closure), "\n")
			if (c.want == "") != (got == "") || !strings.Contains(got, c.want) {
				t.Errorf("problems %q, want %q", got, c.want)
			}
		})
	}
	if got := unlisted(fstest.MapFS{}, closure); len(got) != 1 || !strings.Contains(got[0], "no list") {
		t.Errorf("with no list: %q", got)
	}
}
