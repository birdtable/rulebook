package main

import (
	"crypto/sha256"
	"encoding/json/jsontext"
	"encoding/json/v2"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"syscall"
	"testing"

	"github.com/birdtable/go-testkit"
)

func TestMain(m *testing.M) {
	code, err := testkit.Main(m)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		code = max(code, 1)
	}
	os.Exit(code)
}

func TestTheCommandLineIsClosed(t *testing.T) {
	whole := []string{"apply", "--case", "a.json", "--program", "bin/a", "--out", "runs/a"}
	got, err := parse(whole)
	if want := (options{"a.json", "bin/a", "runs/a"}); err != nil || got != want {
		t.Errorf("parse(%q) = %+v, %v; want %+v", whole, got, err, want)
	}
	for name, args := range map[string][]string{
		"nothing":           nil,
		"another command":   {"once", "--case", "a.json", "--program", "bin/a", "--out", "runs/a"},
		"no case":           {"apply", "--program", "bin/a", "--out", "runs/a"},
		"no program":        {"apply", "--case", "a.json", "--out", "runs/a"},
		"no out":            {"apply", "--case", "a.json", "--program", "bin/a"},
		"an unknown flag":   append(whole[:len(whole):len(whole)], "--tree", "0"),
		"a word at the end": append(whole[:len(whole):len(whole)], "more"),
	} {
		if got, err := parse(args); err == nil {
			t.Errorf("%s: parse(%q) = %+v, want an error", name, args, got)
		}
	}
}

func TestTheTreeIsTheOneHeadNames(t *testing.T) {
	path, err := exec.LookPath("git")
	if err != nil {
		t.Fatal(err)
	}
	dir := t.TempDir()
	if id, err := headTree(t.Context(), dir); err == nil {
		t.Fatalf("headTree = %q in a folder that is no repository, want an error", id)
	}
	git := testkit.Program(path).Dir(dir)
	for _, args := range [][]string{
		{"init", "--quiet", "--object-format=sha1"},
		{"-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "--quiet", "--allow-empty", "--message=empty"},
	} {
		if ended := git.Run(args...); ended.Code != 0 {
			t.Fatalf("git %q: exit %d: %s", args, ended.Code, ended.Stderr)
		}
	}
	// The id git gives the empty tree in every SHA-1 repository.
	const empty = "4b825dc642cb6eb9a060e54bf8d69288fbee4904"
	if id, err := headTree(t.Context(), dir); err != nil || id != empty {
		t.Errorf("headTree = %q, %v; want %q", id, err, empty)
	}
}

func TestAMissingCaseFileIsTheReason(t *testing.T) {
	missing := filepath.Join(t.TempDir(), "case.json")
	err := drive(t.Context(), []string{"apply", "--case", missing, "--program", "a", "--out", "b"})
	if !errors.Is(err, fs.ErrNotExist) {
		t.Errorf("drive = %v, want a file that does not exist", err)
	}
}

// SIGTERM is sent while the driver waits for its case, a pipe the test has yet to write, so it has arrived before the
// first step.
func TestATerminatedDriverSaysThatNothingIsRecorded(t *testing.T) {
	shelf, driver := testkit.Build("internal/shelf"), testkit.Build("cmd/cli-driver")
	if shelf.Path() == "" || driver.Path() == "" {
		t.Fatal(shelf.Run().Stderr, driver.Run().Stderr)
	}
	top := t.TempDir()
	casePath, out := filepath.Join(top, "case.json"), filepath.Join(top, "runs", "hang")
	if err := syscall.Mkfifo(casePath, 0o600); err != nil {
		t.Fatal(err)
	}
	started := driver.StartFor(t, 0, "apply", "--case", casePath, "--program", shelf.Path(), "--out", out)
	type opening struct {
		pipe *os.File
		err  error
	}
	opened, ended := make(chan opening, 1), make(chan testkit.Result, 1)
	go func() {
		pipe, err := os.OpenFile(casePath, os.O_WRONLY, 0) // returns once the pipe is open to read
		opened <- opening{pipe, err}
	}()
	go func() { ended <- started.Wait() }()
	var pipe *os.File
	select {
	case o := <-opened:
		if o.err != nil {
			t.Fatal(o.err)
		}
		pipe = o.pipe
	case r := <-ended:
		// The test opens the pipe to read itself, so that its open to write returns.
		reader, err := os.OpenFile(casePath, os.O_RDONLY|syscall.O_NONBLOCK, 0)
		if err == nil {
			o := <-opened
			err = errors.Join(o.err, o.pipe.Close(), reader.Close())
		}
		t.Fatalf("the driver ended before it was sent SIGTERM, with exit %d and %q (the pipe: %v)", r.Code, r.Stderr, err)
	}
	if err := started.Terminate(); err != nil {
		t.Error(err)
	}
	_, err := pipe.WriteString(`{"format":1,"tool":"shelf","version":"1.0.0","args":["hang"],"seconds":3600}`)
	if err := errors.Join(err, pipe.Close()); err != nil && !errors.Is(err, syscall.EPIPE) {
		t.Error(err)
	}
	if r := <-ended; r.Code != 2 || !strings.HasPrefix(r.Stderr, "cli-driver: not recorded: ") {
		t.Errorf("the driver ended with exit %d and %q, want exit 2 and its reason", r.Code, r.Stderr)
	}
	if _, err := os.Lstat(out); !errors.Is(err, fs.ErrNotExist) {
		t.Errorf("there is a record of a run that was ended: %v", err)
	}
}

// A case is taken from its file to its folder, and what the folder holds is what run.json says: every size and every
// digest is that of the bytes beside it, and no file is there that it does not name.
func TestARecordedCaseHoldsTogether(t *testing.T) {
	shelf := testkit.Build("internal/shelf")
	if shelf.Path() == "" {
		t.Fatal(shelf.Run().Stderr)
	}
	top := t.TempDir()
	casePath, out := filepath.Join(top, "case.json"), filepath.Join(top, "runs", "append")
	text := `{"format":1,"tool":"shelf","version":"1.0.0","args":["append"],"env":{"TERM":"dumb"},"seconds":60}`
	if err := os.WriteFile(casePath, []byte(text), 0o600); err != nil {
		t.Fatal(err)
	}
	args := []string{"apply", "--case", casePath, "--program", shelf.Path(), "--out", out}
	if err := drive(t.Context(), args); err != nil {
		t.Fatal(err)
	}

	var got struct {
		Tree     string `json:"tree"`
		Commands []struct {
			Tool    string            `json:"tool"`
			Args    []string          `json:"args"`
			Env     map[string]string `json:"env"`
			Outputs []struct {
				Name   string `json:"name"`
				Size   int    `json:"size"`
				SHA256 string `json:"sha256"`
			} `json:"outputs"`
		} `json:"commands"`
	}
	whole, err := os.ReadFile(filepath.Join(out, "run.json"))
	if err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(whole, &got); err != nil {
		t.Fatal(err)
	}
	if len(got.Tree) != 40 || len(got.Commands) != 7 {
		t.Fatalf("the tree is %q and there are %d commands, want 40 digits and 7", got.Tree, len(got.Commands))
	}
	named := map[string]bool{"run.json": true}
	for i, c := range got.Commands {
		want := "" // a listing is given none of the five variables
		if i%2 == 1 {
			want = "dumb"
		}
		if c.Env["TERM"] != want {
			t.Errorf("command %d, %s %q, has the TERM %q, want %q", i+1, c.Tool, c.Args, c.Env["TERM"], want)
		}
		for _, o := range c.Outputs {
			body, err := os.ReadFile(filepath.Join(out, o.Name))
			if err != nil {
				t.Fatal(err)
			}
			if sum := fmt.Sprintf("%x", sha256.Sum256(body)); o.Size != len(body) || o.SHA256 != sum {
				t.Errorf("%s is named with %d bytes and %s, and holds %d and %s", o.Name, o.Size, o.SHA256, len(body), sum)
			}
			named[o.Name] = true
		}
	}
	held, err := os.ReadDir(out)
	if err != nil {
		t.Fatal(err)
	}
	for _, f := range held {
		if !named[f.Name()] {
			t.Errorf("%s is in the folder and not in run.json", f.Name())
		}
	}
	if len(named) != 15 || len(held) != 15 {
		t.Errorf("run.json names %d files with itself and the folder holds %d, want 15", len(named), len(held))
	}

	if err := drive(t.Context(), args); err == nil || !strings.Contains(err.Error(), "not empty") {
		t.Errorf("a second run into the same folder = %v, want a refusal", err)
	}
}

// The planted command of cli.commands.2 adds to its note at each --apply. The record of the built driver shows it: the
// listing after the second --apply is not the one after the first. The command that keeps the rule leaves them equal.
func TestARecordedRunTellsACommandThatIsNotSafeToRunTwice(t *testing.T) {
	shelf, driver := testkit.Build("internal/shelf"), testkit.Build("cmd/cli-driver")
	if shelf.Path() == "" || driver.Path() == "" {
		t.Fatal(shelf.Run().Stderr, driver.Run().Stderr)
	}
	for side, again := range map[string]bool{"holds": false, "breaks": true} {
		out := filepath.Join(t.TempDir(), side)
		casePath := filepath.Join("..", "..", "testdata", "cases", "cli.commands.2", side+".json")
		if r := driver.Run("apply", "--case", casePath, "--program", shelf.Path(), "--out", out); r.Code != 0 {
			t.Fatalf("%s: the driver ended with exit %d and %q", side, r.Code, r.Stderr)
		}
		var listed [2][]string
		for i, name := range []string{"5.out", "7.out"} {
			text, err := os.ReadFile(filepath.Join(out, name))
			if err != nil {
				t.Fatal(err)
			}
			listed[i] = slices.Sorted(strings.Lines(string(text)))
		}
		if got := !slices.Equal(listed[0], listed[1]); got != again {
			t.Errorf("%s: the second --apply changed the files: %v, want %v\n%q\n%q", side, got, again, listed[0], listed[1])
		}
	}
}

// A case with a terminal is taken through the built driver: its command finds that size, and run.json states it for the
// three steps that ran there, each with one output.
func TestACaseAtATerminalIsRecordedByTheBuiltDriver(t *testing.T) {
	shelf, driver := testkit.Build("internal/shelf"), testkit.Build("cmd/cli-driver")
	if shelf.Path() == "" || driver.Path() == "" {
		t.Fatal(shelf.Run().Stderr, driver.Run().Stderr)
	}
	top := t.TempDir()
	casePath, out := filepath.Join(top, "case.json"), filepath.Join(top, "runs", "size")
	text := `{"format":1,"tool":"shelf","version":"1.0.0","args":["size"],"env":{"TERM":"xterm"},"seconds":60,"terminal":{"cols":61,"rows":23}}`
	if err := os.WriteFile(casePath, []byte(text), 0o600); err != nil {
		t.Fatal(err)
	}
	if r := driver.Run("apply", "--case", casePath, "--program", shelf.Path(), "--out", out); r.Code != 0 {
		t.Fatalf("the driver ended with exit %d and %q", r.Code, r.Stderr)
	}
	whole, err := os.ReadFile(filepath.Join(out, "run.json"))
	if err != nil {
		t.Fatal(err)
	}
	var got struct {
		Commands []struct {
			Terminal jsontext.Value `json:"terminal"`
			Outputs  []struct {
				Name string `json:"name"`
			} `json:"outputs"`
		} `json:"commands"`
	}
	if err := json.Unmarshal(whole, &got); err != nil {
		t.Fatal(err)
	}
	if len(got.Commands) != 7 {
		t.Fatalf("there are %d commands, want 7", len(got.Commands))
	}
	for i, c := range got.Commands {
		want, outputs := "", 2
		if i%2 == 1 {
			want, outputs = `{"cols":61,"rows":23,"streams":["stdin","stdout","stderr"]}`, 1
		}
		if string(c.Terminal) != want || len(c.Outputs) != outputs {
			t.Errorf("command %d says the terminal %q and names %d outputs, want %q and %d", i+1, c.Terminal, len(c.Outputs), want, outputs)
		}
	}
	if body, err := os.ReadFile(filepath.Join(out, "2.out")); err != nil || string(body) != "61 by 23\r\n" {
		t.Errorf("2.out holds %q, %v; want 61 by 23", body, err)
	}
}
