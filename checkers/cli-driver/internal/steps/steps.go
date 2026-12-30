// Package steps runs a project's command in a folder made for it, in the sequence the case names: by itself the
// seven steps, the command plain and then twice with --apply with a listing of the folder's files before, between and
// after. It says what happened and judges none of it.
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
	Env            map[string]string
	Exit           int
	Stdout, Stderr []byte
}

// listing is the arguments of find for a listing: each file with its SHA-256, in the order find meets them.
var listing = []string{".", "-type", "f", "-exec", "sha256sum", "{}", "+"}

// Take writes the case's files and runs the case's sequence with the program at the absolute path program. The steps
// share one new folder, which holds the folder the program starts in and its home, configuration, cache, data, state,
// runtime and temp folders. A listing is of the whole of it, cat and stat start where the program does, and it is
// removed at the end.
//
// A step that reaches the case's deadline or MaxOutput, ends with no exit code or may have left a process running is an
// error, and so is a listing that fails: there is then nothing to record. A command of the project's that fails is a
// step like any other, and so is a cat or a stat that fails.
func Take(ctx context.Context, program string, c casefile.Case) (taken []Step, err error) {
	if runtime.GOOS != "linux" {
		return nil, fmt.Errorf("the listing is made with GNU find and sha256sum, and a file is read with GNU cat and stat, so a case is run on Linux alone, not on %s", runtime.GOOS)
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

	// system is one of the listing's and the config steps' programs, asked its version the first time.
	found := map[string]gnuFound{}
	system := func(name, pkg, dir string, args []string) (Step, proc.Cmd, error) {
		cmd := proc.Cmd{Dir: dir, Env: []string{path}, Timeout: limit, MaxOutput: MaxOutput}
		if found[name].path == "" {
			f, err := findGNU(ctx, cmd, name, pkg)
			if err != nil {
				return Step{}, proc.Cmd{}, err
			}
			found[name] = f
		}
		cmd.Path = found[name].path
		s, err := once(ctx, cmd, args)
		s.Tool, s.Version = name, found[name].version
		return s, cmd, err
	}
	command := proc.Cmd{Path: program, Dir: work, Env: env, Timeout: limit, MaxOutput: MaxOutput}

	list := func() (s Step, err error) {
		restore, err := readable(top, c.Files)
		if err != nil {
			return Step{}, err
		}
		defer func() { err = errors.Join(err, restore()) }()
		s, _, err = system("find", "findutils", top, listing)
		if err == nil && s.Exit != 0 {
			err = fmt.Errorf("the listing ended with exit %d: %s", s.Exit, strings.TrimSpace(string(s.Stderr)))
		}
		return s, err
	}
	own := func(more ...string) func() (Step, error) {
		return func() (Step, error) {
			s, err := once(ctx, command, append(slices.Clone(c.Args), more...))
			s.Tool, s.Version, s.Env = c.Tool, c.Version, c.Env
			return s, err
		}
	}
	ask := func(name string, args ...string) func() (Step, error) {
		return func() (Step, error) {
			s, _, err := system(name, "coreutils", work, append(args, c.Name))
			return s, err
		}
	}
	for i, step := range sequence(top, c, list, own, ask) {
		s, err := step()
		if err != nil {
			return nil, fmt.Errorf("step %d: %w", i+1, err)
		}
		taken = append(taken, s)
	}
	return taken, nil
}

type stepFunc = func() (Step, error)

// sequence is the commands of the case's steps, one for one as the judge of that name reads them.
func sequence(top string, c casefile.Case, list stepFunc, own func(...string) stepFunc,
	ask func(string, ...string) stepFunc,
) []stepFunc {
	switch c.Steps {
	case casefile.ConfirmByName:
		return []stepFunc{list, own("--apply", "--yes"), list, own("--apply", "--confirm", c.Name), list}
	case casefile.DoneTwice:
		return []stepFunc{own("--apply"), own("--apply")}
	case casefile.ExplainOnly:
		return []stepFunc{list, own("--explain", "--apply"), list}
	case casefile.UnknownKey:
		return []stepFunc{ask("cat"), own()}
	case casefile.UnreadConfig:
		kind := ask("stat", "-c", "%F %n")
		return []stepFunc{kind, own(), before(top, c, makeFolder, kind), own()}
	case casefile.WritableConfig:
		mode := ask("stat", "-c", "%a %n")
		return []stepFunc{mode, own(), before(top, c, letOthersWrite, mode), own()}
	case casefile.AsksForYes:
		return []stepFunc{own("--apply"), own("--apply", "--yes")}
	}
	return []stepFunc{list, own(), list, own("--apply"), list, own("--apply"), list}
}

// before is step with a change to the config file made first. The change stays beneath top, whatever links the
// program left there.
func before(top string, c casefile.Case, change func(*os.Root, casefile.Case) error, step stepFunc) stepFunc {
	return func() (s Step, err error) {
		root, err := os.OpenRoot(top)
		if err != nil {
			return Step{}, err
		}
		if err := errors.Join(change(root, c), root.Close()); err != nil {
			return Step{}, err
		}
		return step()
	}
}

// makeFolder puts a folder where the config file would be: a file that is there and that nobody, root too, can read.
func makeFolder(root *os.Root, c casefile.Case) error {
	return root.MkdirAll(casefile.ConfigPath(c.Name), 0o700)
}

// letOthersWrite gives the config file's group and others the right to write it.
func letOthersWrite(root *os.Root, c casefile.Case) error {
	at := casefile.ConfigPath(c.Name)
	info, err := root.Stat(at)
	if err != nil {
		return err
	}
	return root.Chmod(at, info.Mode().Perm()|0o022)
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

// gnuFound is where a GNU program is, and its version.
type gnuFound struct{ path, version string }

// findGNU finds GNU's program name on PATH: under its own name, or as gnu<name> where another program has that name,
// as uutils has cat and stat on Ubuntu 26.04. Where neither is GNU's, the error is about the one of its own name.
func findGNU(ctx context.Context, program proc.Cmd, name, pkg string) (gnuFound, error) {
	var first error
	for _, file := range []string{name, "gnu" + name} {
		at, err := exec.LookPath(file)
		if err == nil {
			program.Path = at
			var version string
			if version, err = gnuVersion(ctx, program, name, pkg); err == nil {
				return gnuFound{at, version}, nil
			}
		}
		if first == nil {
			first = err
		}
	}
	return gnuFound{}, first
}

// gnuVersion is the version the GNU program name, of the package pkg, prints of itself: find names its package in
// its first line as "find (GNU findutils) 4.9.0", cat and stat as "cat (GNU coreutils) 9.4".
func gnuVersion(ctx context.Context, program proc.Cmd, name, pkg string) (string, error) {
	s, err := once(ctx, program, []string{"--version"})
	if err != nil {
		return "", fmt.Errorf("%s --version: %w", name, err)
	}
	line, _, _ := strings.Cut(string(s.Stdout), "\n")
	version, ok := strings.CutPrefix(line, name+" (GNU "+pkg+") ")
	if !ok || s.Exit != 0 || !casefile.IsVersion(version) {
		return "", fmt.Errorf("%s --version ended with exit %d and %q, not with a version of GNU %s", name, s.Exit, line, name)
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
