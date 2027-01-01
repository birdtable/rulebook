package main

import (
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"

	"golang.org/x/tools/go/analysis"
)

const (
	// flagsFile is the one file the flags come from, beside go.mod.
	flagsFile = "go-analyzers.json"
	// flagsBytes is the most of it that is read.
	flagsBytes = 64 << 10
)

// asked reports whether args are what a person or a CI line types: package
// patterns. go vet calls its tool with -V=full, with
// -flags, or with flags and then a .cfg file.
func asked(args []string) bool {
	if len(args) == 0 || args[0] == "help" || args[0] == "-flags" || strings.HasPrefix(args[0], "-V=") {
		return false
	}
	return !strings.HasSuffix(args[len(args)-1], ".cfg")
}

// vetArgs is the `go vet` that args ask for, from the folder wd: this program
// at self as the vet tool, with what the flags file asks. The file is the one
// beside wd's go.mod, or the one --config names before the packages.
func vetArgs(self, wd string, args []string) ([]string, error) {
	named, args, err := config(args)
	if err != nil {
		return nil, err
	}
	for _, a := range args {
		if strings.HasPrefix(a, "-") {
			return nil, fmt.Errorf("no flag %s: the analyzers' flags come from %s", a, flagsFile)
		}
	}
	if len(args) == 0 {
		return nil, errors.New("name the packages to vet, for example ./...")
	}
	path, text, err := readFlags(wd, named)
	if err != nil {
		return nil, err
	}
	flags, err := parsePlaced(text)
	if err == nil {
		err = known(flags)
	}
	if err != nil {
		return nil, fmt.Errorf("%s does not read: %w", path, err)
	}
	return append(append([]string{"vet", "-vettool=" + self}, flags...), args...), nil
}

// config is the file that --config names before the packages, "" without it,
// and the arguments after it.
func config(args []string) (string, []string, error) {
	if len(args) == 0 || args[0] != "--config" {
		return "", args, nil
	}
	if len(args) < 2 || args[1] == "" || strings.HasPrefix(args[1], "-") {
		return "", nil, errors.New("--config: name the file after it")
	}
	return args[1], args[2:], nil
}

// readFlags is the flags file and its text: the file named, from dir, or else
// the one beside dir's go.mod. No folder above is searched, a link is not
// followed and a longer file is not read: with no file, nothing runs, so a vet
// without the flags never comes out clean.
func readFlags(dir, named string) (string, string, error) {
	path := named
	switch {
	case named == "":
		if _, err := os.Lstat(filepath.Join(dir, "go.mod")); err != nil {
			return "", "", fmt.Errorf("run it in the folder that holds go.mod: %w", err)
		}
		path = filepath.Join(dir, flagsFile)
	case !filepath.IsAbs(named):
		path = filepath.Join(dir, named)
	}
	info, err := os.Lstat(path)
	switch {
	case errors.Is(err, fs.ErrNotExist) && named == "":
		return "", "", fmt.Errorf("no %s beside go.mod in %s: write it", flagsFile, dir)
	case err != nil:
		return "", "", err
	case !info.Mode().IsRegular():
		return "", "", fmt.Errorf("%s is not a regular file", path)
	case info.Size() > flagsBytes:
		return "", "", fmt.Errorf("%s is over %d bytes", path, flagsBytes)
	}
	text, err := os.ReadFile(path)
	if err != nil {
		return "", "", fmt.Errorf("read the analyzers' flags: %w", err)
	}
	return path, string(text), nil
}

// known refuses an analyzer that is on and that this tool has not, and a flag
// that its analyzer has not.
func known(words []string) error {
	for _, w := range words {
		name, _, _ := strings.Cut(strings.TrimPrefix(w, "-"), "=")
		analyzer, flag, isFlag := strings.Cut(name, ".")
		i := slices.IndexFunc(analyzers, func(a *analysis.Analyzer) bool { return a.Name == analyzer })
		switch {
		case !isFlag && i < 0:
			return fmt.Errorf("no analyzer is named %s", name)
		case isFlag && (i < 0 || analyzers[i].Flags.Lookup(flag) == nil):
			return fmt.Errorf("no analyzer has the flag %s", name)
		}
	}
	return nil
}

// needs is each rule whose analyzer judges nothing until the project names
// something, with the flag that names it.
var needs = []struct{ rule, flag string }{
	{"tests.doubles.3", "manageddouble.managed"},
	{"service.events.3", "eventfamily.publish"},
	{"service.outbox.6", "outboxpayload.write"},
	{"service.outbound.1", "permissionstring.checks"},
	{"arch.ports.19", "reportfield.deciding"},
	{"arch.shared.15", "sharedexport.exports"},
	{"arch.ports.16", "registrycall.register"},
	{"cli.environment.14", "promptflag.prompts"},
	{"cli.environment.3", "terminalquery.rendering"},
	{"daemon.units.4", "statewriter.writers"},
	{"arch.ports.14", "writehandle.handle"},
	{"store.schemas.2", "versionfield.write"},
}

// unheld says, for each such analyzer that words turns on and gives no flag,
// that its rule was not checked, so a clean run is never read as holding it.
func unheld(words []string) []string {
	var lines []string
	for _, n := range needs {
		analyzer, _, _ := strings.Cut(n.flag, ".")
		if !slices.Contains(words, "-"+analyzer+"=true") {
			continue
		}
		given := slices.ContainsFunc(words, func(w string) bool {
			value, ok := strings.CutPrefix(w, "-"+n.flag+"=")
			return ok && value != ""
		})
		if !given {
			lines = append(lines, fmt.Sprintf("%s checked nothing: -%s is not set", n.rule, n.flag))
		}
	}
	return lines
}

// goCommand is go with args. No package driver of the environment or of PATH
// is started for it.
func goCommand(args []string, stdout, stderr io.Writer) *exec.Cmd {
	cmd := exec.Command("go", args...)
	cmd.Env = append(cmd.Environ(), "GOPACKAGESDRIVER=off")
	cmd.Stdout, cmd.Stderr = stdout, stderr
	return cmd
}

// anyPackage is an error when the patterns name no package, or one that does
// not load.
func anyPackage(patterns []string, stderr io.Writer) error {
	var out strings.Builder
	if err := goCommand(append([]string{"list"}, patterns...), &out, stderr).Run(); err != nil {
		return fmt.Errorf("list the packages: %w", err)
	}
	if strings.TrimSpace(out.String()) == "" {
		return fmt.Errorf("no package to vet in %s", strings.Join(patterns, " "))
	}
	return nil
}

// vet runs go vet with this program as its tool and is the code to leave with:
// not 0 on a finding, on a package that does not load, with no package to vet,
// and while a rule's flag is not set.
func vet(args []string, stdout, stderr io.Writer) int {
	self, err := os.Executable()
	var wd string
	var words []string
	if err == nil {
		wd, err = os.Getwd()
	}
	if err == nil {
		words, err = vetArgs(self, wd, args)
	}
	if err == nil {
		// vetArgs has taken args, so --config holds its file.
		_, patterns, _ := config(args)
		err = anyPackage(patterns, stderr)
	}
	if err == nil {
		missing := unheld(words)
		for _, line := range missing {
			fmt.Fprintln(stderr, "go-analyzers:", line)
		}
		err = goCommand(words, stdout, stderr).Run()
		if exit := (*exec.ExitError)(nil); errors.As(err, &exit) {
			return exit.ExitCode()
		}
		if err == nil && len(missing) != 0 {
			return 1
		}
	}
	if err != nil {
		fmt.Fprintln(stderr, "go-analyzers:", err)
		return 1
	}
	return 0
}
