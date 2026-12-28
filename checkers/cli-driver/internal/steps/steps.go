// Package steps runs a project's command plain and then twice with --apply, in a folder made for it, and lists the
// files of that folder before, between and after. It says what happened and judges none of it.
package steps

import (
	"context"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"maps"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"time"

	"github.com/birdtable/go-testkit"

	"github.com/birdtable/rulebook/checkers/cli-driver/internal/casefile"
)

// Step is one command that was run, how it ended and what it wrote, byte for byte.
type Step struct {
	Tool, Version string
	Args          []string
	// Env is those of a recorded run's five variables that were set.
	Env            map[string]string
	Exit           int
	Stdout, Stderr []byte
}

// listing is the arguments of find for a listing: each file with its SHA-256, in the order find meets them.
var listing = []string{".", "-type", "f", "-exec", "sha256sum", "{}", "+"}

// Take runs the seven steps with the program at the absolute path program: a listing, the case's command, a listing,
// the command with --apply, a listing, the same again, and a listing. They share one new folder, which holds the
// folder the program starts in and its home, configuration, cache, data, state, runtime and temp folders. The whole
// of it is listed, and it is removed at the end.
//
// A step that reaches the case's deadline or ends with no exit code is an error, and so is a listing that fails:
// there is then nothing to record. A command of the project's that fails is a step like any other.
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
	for _, name := range slices.Sorted(maps.Keys(c.Env)) {
		env = append(env, name+"="+c.Env[name])
	}
	limit := time.Duration(c.Seconds) * time.Second

	findPath, err := exec.LookPath("find")
	if err != nil {
		return nil, err
	}
	// The environment of both is testkit's allow list and what Env adds: a variable of the driver's own that is on
	// neither, such as CI or TERM, never reaches them.
	find := testkit.Program(findPath).Dir(top)
	command := testkit.Program(program).Dir(work).Env(env...)

	version, err := findVersion(ctx, find, limit)
	if err != nil {
		return nil, err
	}
	list := func() (Step, error) {
		s, err := once(ctx, find, limit, listing)
		if err == nil && s.Exit != 0 {
			err = fmt.Errorf("the listing ended with exit %d: %s", s.Exit, strings.TrimSpace(string(s.Stderr)))
		}
		s.Tool, s.Version = "find", version
		return s, err
	}
	project := func(args []string) func() (Step, error) {
		return func() (Step, error) {
			s, err := once(ctx, command, limit, args)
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
	for _, name := range []string{"work", "home", "config", "cache", "data", "state", "runtime", "temp"} {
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
// keep its files, so each folder is the owner's to write first. No link is followed, and none leads out of top.
func remove(top string) error {
	root, err := os.OpenRoot(top)
	if err != nil {
		return errors.Join(err, os.RemoveAll(top))
	}
	err = fs.WalkDir(root.FS(), ".", func(path string, d fs.DirEntry, err error) error {
		if err != nil || !d.IsDir() {
			return err
		}
		return root.Chmod(path, 0o700)
	})
	return errors.Join(err, root.Close(), os.RemoveAll(top))
}

// findVersion is the version GNU find prints of itself.
func findVersion(ctx context.Context, find *testkit.Binary, limit time.Duration) (string, error) {
	s, err := once(ctx, find, limit, []string{"--version"})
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

// once runs a program to its end, through pipes and with an empty stdin.
func once(ctx context.Context, program *testkit.Binary, limit time.Duration, args []string) (Step, error) {
	ctx, cancel := context.WithTimeout(ctx, limit)
	defer cancel()
	started, err := program.Start(ctx, args...)
	if err != nil {
		return Step{}, err
	}
	ended := started.Wait()
	stdout, outErr := io.ReadAll(started.Stdout())
	stderr, errErr := io.ReadAll(started.Stderr())
	if err := errors.Join(outErr, errErr); err != nil {
		return Step{}, err
	}
	// testkit adds what went wrong with the run itself after the program's own stderr.
	if added := strings.TrimPrefix(ended.Stderr, string(stderr)); added != "" {
		return Step{}, errors.New(strings.TrimSpace(added))
	}
	if ended.Code < 0 {
		return Step{}, errors.New("the program ended with no exit code")
	}
	return Step{Args: args, Exit: ended.Code, Stdout: stdout, Stderr: stderr}, nil
}
