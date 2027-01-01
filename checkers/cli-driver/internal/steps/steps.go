// Package steps runs a project's command plain and then twice with --apply, in a folder made for it, and lists the
// files of that folder before, between and after. It says what happened and judges none of it.
package steps

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"maps"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"time"

	"github.com/birdtable/go-proc/proc"

	"github.com/birdtable/rulebook/checkers/cli-driver/internal/casefile"
)

// MaxOutput is the most bytes a recorded run takes of one output. A step that writes more to one is ended.
const MaxOutput = 16 << 20

// Step is one command that was run, how it ended and what it wrote, byte for byte.
type Step struct {
	Tool, Version string
	Args          []string
	// Env is those of a recorded run's five variables that were set.
	Env  map[string]string
	Exit int
	// Terminal is set where the command ran at a terminal, and Stdout then holds all it wrote there: its stdout and
	// stderr are one stream.
	Terminal       *casefile.Terminal
	Stdout, Stderr []byte
}

// listing is the arguments of find for a listing: each file with its SHA-256, in the order find meets them.
var listing = []string{".", "-type", "f", "-exec", "sha256sum", "{}", "+"}

// Take writes the case's files and runs the seven steps with the program at the absolute path program: a listing, the case's command, a listing,
// the command with --apply, a listing, the same again, and a listing. They share one new folder, which holds the
// folder the program starts in and its home, configuration, cache, data, state, runtime and temp folders. The whole
// of it is listed, and it is removed at the end.
//
// A step that reaches the case's deadline or MaxOutput, ends with no exit code or may have left a process running is an
// error, and so are a listing that fails and a step at a terminal that ends before a prompt it was to answer: there is then nothing to record. A command of the project's that fails is a
// step like any other.
func Take(ctx context.Context, program string, c casefile.Case) (taken []Step, err error) {
	if runtime.GOOS != "linux" {
		return nil, fmt.Errorf("the listing is made with GNU find and sha256sum, so a case is run on Linux alone, not on %s", runtime.GOOS)
	}
	top, err := os.MkdirTemp("", "cli-driver-")
	if err != nil {
		return nil, err
	}
	defer func() { err = errors.Join(err, remove(top)) }()
	work, env, err := lay(top)
	if err != nil {
		return nil, err
	}
	if err := place(top, c.Files); err != nil {
		return nil, err
	}
	// Env is the whole environment of a run: of the driver's own variables PATH alone reaches a program, not LANG or CI.
	path := "PATH=" + os.Getenv("PATH")
	env = append(env, path)
	for _, name := range slices.Sorted(maps.Keys(c.Env)) {
		env = append(env, name+"="+c.Env[name])
	}
	limit := time.Duration(c.Seconds) * time.Second

	findPath, err := exec.LookPath("find")
	if err != nil {
		return nil, err
	}
	find := proc.Cmd{Path: findPath, Dir: top, Env: []string{path}, Timeout: limit, MaxOutput: MaxOutput}
	command := proc.Cmd{Path: program, Dir: work, Env: env, Timeout: limit, MaxOutput: MaxOutput}

	version, err := findVersion(ctx, find)
	if err != nil {
		return nil, err
	}
	list := func() (s Step, err error) {
		restore, err := readable(top, c.Files)
		if err != nil {
			return Step{}, err
		}
		defer func() { err = errors.Join(err, restore()) }()
		s, err = once(ctx, find, listing)
		if err == nil && s.Exit != 0 {
			err = fmt.Errorf("the listing ended with exit %d: %s", s.Exit, strings.TrimSpace(string(s.Stderr)))
		}
		s.Tool, s.Version = "find", version
		return s, err
	}
	project := func(args []string) func() (Step, error) {
		return func() (Step, error) {
			var s Step
			var err error
			if c.Terminal == nil {
				s, err = once(ctx, command, args)
			} else {
				s, err = atTerminal(ctx, command, args, *c.Terminal)
			}
			s.Tool, s.Version, s.Env = c.Tool, c.Version, c.Env
			return s, err
		}
	}
	plain, apply := project(c.Args), project(append(slices.Clone(c.Args), "--apply"))
	for i, step := range []func() (Step, error){list, plain, list, apply, list, apply, list} {
		s, err := step()
		if err != nil {
			return nil, fmt.Errorf("step %d: %w", i+1, err)
		}
		taken = append(taken, s)
	}
	return taken, nil
}

// lay makes the folders of a case beneath top, and answers the one the program starts in and the variables that name
// the others.
func lay(top string) (work string, env []string, err error) {
	at := func(name string) string { return filepath.Join(top, name) }
	for _, name := range casefile.Folders() {
		if err := os.Mkdir(at(name), 0o700); err != nil {
			return "", nil, err
		}
	}
	return at("work"), []string{
		"PWD=" + at("work"), "HOME=" + at("home"),
		"XDG_CONFIG_HOME=" + at("config"), "XDG_CACHE_HOME=" + at("cache"), "XDG_DATA_HOME=" + at("data"),
		"XDG_STATE_HOME=" + at("state"), "XDG_RUNTIME_DIR=" + at("runtime"),
		"TMPDIR=" + at("temp"), "TMP=" + at("temp"), "TEMP=" + at("temp"),
	}, nil
}

// remove deletes top and all that is beneath it. The program may have left a folder nobody can write to, which would
// keep its files, so each folder is the owner's to write first. No link is followed, and none leads out of top. The
// walk goes on past a folder that cannot be changed, so the rest is still removed, and its error is answered.
func remove(top string) error {
	root, err := os.OpenRoot(top)
	if err != nil {
		return errors.Join(err, os.RemoveAll(top))
	}
	var failed error
	err = fs.WalkDir(root.FS(), ".", func(path string, d fs.DirEntry, err error) error {
		if err == nil && d.IsDir() {
			err = root.Chmod(path, 0o700)
		}
		failed = errors.Join(failed, err)
		return nil
	})
	return errors.Join(failed, err, root.Close(), os.RemoveAll(top))
}

// findVersion is the version GNU find prints of itself.
func findVersion(ctx context.Context, find proc.Cmd) (string, error) {
	s, err := once(ctx, find, []string{"--version"})
	if err != nil {
		return "", fmt.Errorf("find --version: %w", err)
	}
	line, _, _ := strings.Cut(string(s.Stdout), "\n")
	version, ok := strings.CutPrefix(line, "find (GNU findutils) ")
	if !ok || s.Exit != 0 || !casefile.IsVersion(version) {
		return "", fmt.Errorf("find --version ended with exit %d and %q, not with a version of GNU find", s.Exit, line)
	}
	return version, nil
}

// errLeft says "may have": go-proc doesn't tell a process left running from a list of processes it could not make.
var errLeft = errors.New("the command may have left a process running when it exited, and what that process would " +
	"have written is in no listing: let the command wait for what it starts, then run the driver again; " +
	"in a container, start it with an init that reaps (docker run --init)")

// once runs a program to its end, through pipes and with an empty stdin.
func once(ctx context.Context, program proc.Cmd, args []string) (Step, error) {
	program.Args = args
	ended, err := proc.Run(ctx, program)
	switch {
	case err != nil:
		return Step{}, err
	case ended.Left:
		return Step{}, errLeft
	case ended.Code < 0:
		return Step{}, errors.New("the program ended with no exit code")
	}
	return Step{Args: args, Exit: ended.Code, Stdout: ended.Stdout, Stderr: ended.Stderr}, nil
}
