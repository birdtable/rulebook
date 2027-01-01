// Command parity writes the recorded run that gates.shared.9 is judged by: each row of the parity table, and what the
// old check and its replacement did on each of the old check's plants. It judges nothing.
//
//	parity <table> <plants folder> <old check> <new check>
//
// The table is one line a rule of the old check: the old rule, the new rule or -, and for a dropped rule its reason,
// split by tabs. A plant is a folder <plants folder>/<old rule>/<plant>/. Each check is a program run in the plant's
// folder: exit 0 is quiet, and exit 1 with its findings on stdout is fired. Anything else ends the writer with 2, so
// a check that crashed counts as neither.
package main

import (
	"context"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"

	"github.com/birdtable/rulebook/checkers/test-records/internal/record"
)

type oldRule struct {
	Item    string `json:"item"`
	ID      string `json:"id"`
	To      string `json:"to,omitzero"`
	Dropped string `json:"dropped,omitzero"`
}

type plant struct {
	Item  string `json:"item"`
	Rule  string `json:"rule"`
	Plant string `json:"plant"`
	Old   bool   `json:"old"`
	New   bool   `json:"new"`
}

func main() {
	if err := write(context.Background(), os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, "parity: not recorded:", err)
		os.Exit(2)
	}
}

func write(ctx context.Context, args []string) error {
	if len(args) != 4 {
		return errors.New("usage: parity <table> <plants folder> <old check> <new check>")
	}
	table, plants := args[0], args[1]
	// Each check is started in a plant's folder, so a relative path would name another file there.
	old, err := filepath.Abs(args[2])
	if err != nil {
		return err
	}
	replacement, err := filepath.Abs(args[3])
	if err != nil {
		return err
	}
	return record.Write(ctx, "parity", "parity", args, func() ([]any, error) {
		items, err := rows(table)
		if err != nil {
			return nil, err
		}
		rules, err := folders(plants)
		if err != nil {
			return nil, err
		}
		for _, rule := range rules {
			names, err := folders(filepath.Join(plants, rule))
			if err != nil {
				return nil, err
			}
			for _, name := range names {
				at := filepath.Join(plants, rule, name)
				was, err := fires(ctx, old, at)
				if err != nil {
					return nil, err
				}
				is, err := fires(ctx, replacement, at)
				if err != nil {
					return nil, err
				}
				items = append(items, plant{Item: "parity-plant", Rule: rule, Plant: name, Old: was, New: is})
			}
		}
		return items, nil
	})
}

func rows(table string) ([]any, error) {
	text, err := os.ReadFile(table)
	if err != nil {
		return nil, err
	}
	var items []any
	for line := range strings.Lines(string(text)) {
		line = strings.TrimRight(line, "\r\n")
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		fields := strings.Split(line+"\t\t", "\t")
		row := oldRule{Item: "old-rule", ID: fields[0], To: fields[1], Dropped: fields[2]}
		if row.To == "-" {
			row.To = ""
		}
		items = append(items, row)
	}
	return items, nil
}

// folders is the names of the folders in dir, in order.
func folders(dir string) ([]string, error) {
	held, err := os.ReadDir(dir)
	if err != nil {
		return nil, err
	}
	var names []string
	for _, entry := range held {
		if entry.IsDir() {
			names = append(names, entry.Name())
		}
	}
	return names, nil
}

func fires(ctx context.Context, program, folder string) (bool, error) {
	ctx, cancel := context.WithTimeout(ctx, time.Minute)
	defer cancel()
	cmd := exec.CommandContext(ctx, program)
	cmd.Dir, cmd.Stderr = folder, os.Stderr
	said, err := cmd.Output()
	if err == nil {
		return false, nil
	}
	if exit := (*exec.ExitError)(nil); errors.As(err, &exit) && exit.ExitCode() == 1 && len(said) > 0 {
		return true, nil
	}
	return false, fmt.Errorf("%s in %s is neither quiet nor fired with a finding: %w", program, folder, err)
}
