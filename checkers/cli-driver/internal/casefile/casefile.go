// Package casefile reads a case: the one command the driver runs, what it is given and its deadline.
package casefile

import (
	"encoding/json/v2"
	"errors"
	"fmt"
	"io/fs"
	"path"
	"slices"
	"strconv"
	"strings"
	"unicode"

	"github.com/birdtable/go-files/confine"
)

// The bounds a recorded run sets on what a case names, and the longest deadline of one step. A run takes 64 arguments,
// and --apply is one of them.
const (
	maxArgs    = 63
	maxText    = 1 << 10
	maxVersion = 64
	maxSeconds = 3600
	maxFiles   = 32
	maxContent = 64 << 10
	maxAnswers = 16
	// maxSide is the most columns or rows a recorded run states.
	maxSide = 65535
)

// Case is one case file. Its keys are a closed list.
type Case struct {
	// Format is 1.
	Format int `json:"format"`
	// Tool and Version name the program in the recorded run.
	Tool    string `json:"tool"`
	Version string `json:"version"`
	// Args is the project's command, without the flags the steps add.
	Args []string `json:"args"`
	// Env is the variables the program is given beside its folders, each a name of a recorded run.
	Env map[string]string `json:"env"`
	// Seconds is the deadline of each step.
	Seconds int `json:"seconds"`
	// Files is what is written beneath the case's folder before the first step.
	Files []File `json:"files"`
	// Terminal, where set, has the case's command run at a terminal, and through pipes where absent.
	Terminal *Terminal `json:"terminal"`
}

// Terminal is the terminal a case's command is run at: its size, and what is typed there.
type Terminal struct {
	Cols    int      `json:"cols"`
	Rows    int      `json:"rows"`
	Answers []Answer `json:"answers"`
}

// Answer types Send once Await has been written, each after the one before it.
type Answer struct {
	Await string `json:"await"`
	Send  string `json:"send"`
}

// File is one file a case starts with.
type File struct {
	// Path is from the case's top folder, with / between its names, the first of them one of the folders there.
	Path string `json:"path"`
	// Content is the file's text, empty when absent.
	Content string `json:"content"`
	// Mode is the permissions in three octal digits, 600 when absent.
	Mode string `json:"mode"`
}

// Folders is the folders of a case's top folder: the one the program starts in and those its variables name.
func Folders() []string {
	return []string{"work", "home", "config", "cache", "data", "state", "runtime", "temp"}
}

// Perm is the permissions Mode names.
func (f File) Perm() (fs.FileMode, error) {
	if f.Mode == "" {
		return 0o600, nil
	}
	mode, err := strconv.ParseUint(f.Mode, 8, 32)
	if err != nil || len(f.Mode) != 3 {
		return 0, fmt.Errorf("files: %q: mode %q is not three octal digits", f.Path, f.Mode)
	}
	return fs.FileMode(mode), nil
}

// Read reads a case file. A key it does not know, a key given twice and a value a recorded run could not hold are
// refused.
func Read(b []byte) (Case, error) {
	var c Case
	if err := json.Unmarshal(b, &c, json.RejectUnknownMembers(true)); err != nil {
		return Case{}, fmt.Errorf("the case file: %w", err)
	}
	if err := c.check(); err != nil {
		return Case{}, fmt.Errorf("the case file: %w", err)
	}
	return c, nil
}

func (c Case) check() error {
	switch {
	case c.Format != 1:
		return fmt.Errorf("format is %d, not 1", c.Format)
	case c.Tool == "":
		return errors.New("tool is missing")
	case !IsVersion(c.Version):
		return fmt.Errorf("version is 1 to %d letters, digits and . _ + -", maxVersion)
	case len(c.Args) > maxArgs:
		return fmt.Errorf("args holds more than %d texts", maxArgs)
	case c.Seconds < 1 || c.Seconds > maxSeconds:
		return fmt.Errorf("seconds is not 1 to %d", maxSeconds)
	}
	for _, s := range append([]string{c.Tool}, c.Args...) {
		if len(s) > maxText || strings.ContainsFunc(s, unicode.IsControl) {
			return errors.New("tool or args holds a text over 1 KiB or with a control character")
		}
	}
	for _, s := range c.Args {
		if flag, _, _ := strings.Cut(s, "="); slices.Contains(stepFlags, flag) {
			return fmt.Errorf("args holds %s, a flag the steps add where they need it", flag)
		}
	}
	for name, value := range c.Env {
		if !inRun(name, value) {
			return fmt.Errorf("env: %q with the value %q has no place in a recorded run", name, value)
		}
	}
	if err := c.checkTerminal(); err != nil {
		return err
	}
	return checkFiles(c.Files)
}

// checkTerminal refuses a terminal a recorded run could not state, and an answer that waits for nothing or types
// nothing.
func (c Case) checkTerminal() error {
	t := c.Terminal
	switch {
	case t == nil:
		return nil
	case t.Cols < 1 || t.Cols > maxSide || t.Rows < 1 || t.Rows > maxSide:
		return fmt.Errorf("terminal: cols and rows are each 1 to %d", maxSide)
	case c.Env["TERM"] == "":
		return errors.New("terminal: env holds no TERM, so nobody could tell whether colour was allowed")
	case len(t.Answers) > maxAnswers:
		return fmt.Errorf("terminal: answers holds more than %d answers", maxAnswers)
	}
	for _, a := range t.Answers {
		if a.Await == "" || a.Send == "" || len(a.Await) > maxText || len(a.Send) > maxText {
			return errors.New("terminal: an answer has an await and a send, each of 1 byte to 1 KiB")
		}
	}
	return nil
}

// checkFiles refuses a file that could not be written where it is named, or that another one stands in the way of.
func checkFiles(files []File) error {
	if len(files) > maxFiles {
		return fmt.Errorf("files holds more than %d files", maxFiles)
	}
	for i, f := range files {
		first, rest, _ := strings.Cut(f.Path, "/")
		_, err := confine.Local(f.Path)
		switch {
		case err != nil || len(f.Path) > maxText || strings.ContainsFunc(f.Path, unicode.IsControl) ||
			path.Clean(f.Path) != f.Path || !slices.Contains(Folders(), first) || rest == "":
			return fmt.Errorf("files: path %q is not a clean path to a file in one of %s", f.Path, strings.Join(Folders(), ", "))
		case len(f.Content) > maxContent:
			return fmt.Errorf("files: %q: content is over %d KiB", f.Path, maxContent>>10)
		}
		if _, err := f.Perm(); err != nil {
			return err
		}
		for _, other := range files[:i] {
			if f.Path == other.Path || strings.HasPrefix(f.Path, other.Path+"/") || strings.HasPrefix(other.Path, f.Path+"/") {
				return fmt.Errorf("files: %q and %q cannot both be files", other.Path, f.Path)
			}
		}
	}
	return nil
}

// stepFlags is the flags that make a command something else than its plain run.
var stepFlags = []string{"--apply", "--yes", "--confirm", "--explain"}

// IsVersion is whether a recorded run takes s as a tool's version.
func IsVersion(s string) bool {
	return s != "" && len(s) <= maxVersion && !strings.ContainsFunc(s, func(r rune) bool {
		return (r < 'a' || r > 'z') && (r < 'A' || r > 'Z') && (r < '0' || r > '9') && !strings.ContainsRune("._+-", r)
	})
}

// inRun is whether a recorded run may say that the variable had the value.
func inRun(name, value string) bool {
	switch name {
	case "NO_COLOR", "CI", "CLICOLOR_FORCE":
		return value == "1"
	case "TERM":
		return slices.Contains([]string{"dumb", "xterm"}, value)
	case "COLUMNS":
		n, err := strconv.Atoi(value)
		return err == nil && n >= 1 && n <= 65535 && strconv.Itoa(n) == value
	}
	return false
}
