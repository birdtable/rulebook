// Package runfile writes a recorded run, format 2: a folder with run.json and, beside it, each output of its commands.
package runfile

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json/v2"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"runtime"
	"strings"

	"github.com/birdtable/rulebook/checkers/cli-driver/internal/steps"
)

// The bounds of the form, beside steps.MaxOutput. A run over one of them is not written, and nothing is cut.
const (
	maxName     = 64
	maxRun      = 1 << 20
	maxTogether = 64 << 20 // the outputs and run.json
)

type run struct {
	Format   int       `json:"format"`
	Tree     string    `json:"tree"`
	OS       string    `json:"os"`
	Commands []command `json:"commands"`
}

// A command that says nothing of a terminal ran through pipes, which is how the form says so.
type command struct {
	Tool    string            `json:"tool"`
	Version string            `json:"version"`
	Args    []string          `json:"args"`
	Exit    int               `json:"exit"`
	Env     map[string]string `json:"env"`
	// Terminal is absent for a piped run.
	Terminal *terminal `json:"terminal,omitzero"`
	Outputs  []output  `json:"outputs"`
}

type terminal struct {
	Cols    int      `json:"cols"`
	Rows    int      `json:"rows"`
	Streams []string `json:"streams"`
}

type output struct {
	Name   string `json:"name"`
	Size   int    `json:"size"`
	SHA256 string `json:"sha256"`
	body   []byte
}

// Free is whether a run may be written to the folder dir: its name is one the form takes, and there is nothing in it.
func Free(dir string) error {
	abs, err := filepath.Abs(dir)
	if err != nil {
		return err
	}
	if name := filepath.Base(abs); !isName(name) {
		return fmt.Errorf("the run's name %q is not 1 to %d small letters, digits and hyphens, or is a device's", name, maxName)
	}
	info, err := os.Lstat(dir)
	if errors.Is(err, fs.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	if !info.IsDir() {
		return fmt.Errorf("%s is there and is no folder", dir)
	}
	held, err := os.ReadDir(dir)
	if err != nil {
		return err
	}
	if len(held) > 0 {
		return fmt.Errorf("the folder %s is not empty", dir)
	}
	return nil
}

// isName is the form's rule for the name of a run.
func isName(s string) bool {
	if s == "" || len(s) > maxName || strings.Trim(s, "abcdefghijklmnopqrstuvwxyz0123456789-") != "" {
		return false
	}
	switch s {
	case "con", "prn", "aux", "nul":
		return false
	}
	port := strings.HasPrefix(s, "com") || strings.HasPrefix(s, "lpt")
	return !port || len(s) != 4 || s[3] < '0' || s[3] > '9'
}

// Write writes the steps to the folder dir as the run of the tree: step n's streams are the outputs n.out and n.err,
// and n.out alone holds what a step wrote at a terminal.
// run.json comes last and is moved in whole, so a run that broke off has none.
func Write(dir, tree string, taken []steps.Step) error {
	if err := Free(dir); err != nil {
		return err
	}
	r := run{Format: 2, Tree: tree, OS: runtime.GOOS}
	total := 0
	for i, s := range taken {
		c := command{Tool: s.Tool, Version: s.Version, Args: s.Args, Exit: s.Exit, Env: s.Env}
		streams := []output{{Name: fmt.Sprintf("%d.out", i+1), body: s.Stdout}}
		if s.Terminal == nil {
			streams = append(streams, output{Name: fmt.Sprintf("%d.err", i+1), body: s.Stderr})
		} else {
			c.Terminal = &terminal{Cols: s.Terminal.Cols, Rows: s.Terminal.Rows, Streams: []string{"stdin", "stdout", "stderr"}}
		}
		for _, o := range streams {
			sum := sha256.Sum256(o.body)
			o.Size, o.SHA256 = len(o.body), hex.EncodeToString(sum[:])
			if o.Size > steps.MaxOutput {
				return fmt.Errorf("%s holds %d bytes, over the %d of an output", o.Name, o.Size, steps.MaxOutput)
			}
			total += o.Size
			c.Outputs = append(c.Outputs, o)
		}
		r.Commands = append(r.Commands, c)
	}
	text, err := json.Marshal(r, json.Deterministic(true))
	if err != nil {
		return err
	}
	if len(text) > maxRun {
		return fmt.Errorf("run.json holds %d bytes, over its %d", len(text), maxRun)
	}
	if total += len(text); total > maxTogether {
		return fmt.Errorf("the outputs and run.json hold %d bytes, over the %d of a run", total, maxTogether)
	}

	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	for _, c := range r.Commands {
		for _, o := range c.Outputs {
			if err := create(filepath.Join(dir, o.Name), o.body); err != nil {
				return err
			}
		}
	}
	part := filepath.Join(dir, "run.json.part")
	if err := create(part, text); err != nil {
		return err
	}
	return os.Rename(part, filepath.Join(dir, "run.json"))
}

// create writes a new file, and never one that is there.
func create(path string, body []byte) error {
	f, err := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o644)
	if err != nil {
		return err
	}
	_, err = f.Write(body)
	return errors.Join(err, f.Close())
}
