// Package casefile reads a case: the one command the driver runs, what it is given and its deadline.
package casefile

import (
	"encoding/json/v2"
	"errors"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"unicode"
)

// The bounds a recorded run sets on what a case names, and the longest deadline of one step. A run takes 64 arguments,
// and --apply is one of them.
const (
	maxArgs    = 63
	maxText    = 1 << 10
	maxVersion = 64
	maxSeconds = 3600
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
