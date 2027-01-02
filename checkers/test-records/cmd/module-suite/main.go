// Command module-suite writes the recorded run that go.style.6 and tests.isolation.13 are judged by: what each module's
// tests reached and wrote, and whether they still pass with the module emptied. It judges nothing.
//
//	module-suite <config.json>
//
// The config is {"modules": [{"module": "orders", "allowed": ["store"], "owns": ["orders"], "full": [...],
// "emptied": [...], "observed": "orders.json"}]}. full runs the module's tests and leaves in observed
// {"reached": [...], "writes": [...]}: the imports they reached and the tables they wrote. emptied runs them with the
// module's own code emptied. Which imports are allowed and which tables the module owns is the project's word.
package main

import (
	"context"
	"encoding/json/v2"
	"errors"
	"fmt"
	"io/fs"
	"os"

	"github.com/birdtable/rulebook/checkers/test-records/internal/command"
	"github.com/birdtable/rulebook/checkers/test-records/internal/record"
)

type module struct {
	Module   string   `json:"module"`
	Allowed  []string `json:"allowed"`
	Owns     []string `json:"owns"`
	Full     []string `json:"full"`
	Emptied  []string `json:"emptied"`
	Observed string   `json:"observed"`
}

type observed struct {
	Reached []string `json:"reached"`
	Writes  []string `json:"writes"`
}

type suite struct {
	Item    string   `json:"item"`
	Module  string   `json:"module"`
	Allowed []string `json:"allowed"`
	Reached []string `json:"reached"`
	Owns    []string `json:"owns"`
	Writes  []string `json:"writes"`
}

type emptied struct {
	Item    string `json:"item"`
	Module  string `json:"module"`
	Full    string `json:"full"`
	Emptied string `json:"emptied"`
}

func main() {
	if err := write(context.Background(), os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, "module-suite: not recorded:", err)
		os.Exit(2)
	}
}

func write(ctx context.Context, args []string) error {
	if len(args) != 1 {
		return errors.New("usage: module-suite <config.json>")
	}
	text, err := os.ReadFile(args[0])
	if err != nil {
		return err
	}
	var c struct {
		Modules []module `json:"modules"`
	}
	if err := json.Unmarshal(text, &c, json.RejectUnknownMembers(true)); err != nil {
		return fmt.Errorf("%s: %w", args[0], err)
	}
	return record.Write(ctx, "module-suite", "module-suite", args, func() ([]any, error) {
		var items []any
		for _, m := range c.Modules {
			full, seen, err := observe(ctx, m)
			if err != nil {
				return nil, fmt.Errorf("%s: %w", m.Module, err)
			}
			without, err := came(ctx, m.Emptied)
			if err != nil {
				return nil, fmt.Errorf("%s: %w", m.Module, err)
			}
			items = append(items,
				suite{Item: "suite-module", Module: m.Module, Allowed: m.Allowed, Reached: seen.Reached, Owns: m.Owns,
					Writes: seen.Writes},
				emptied{Item: "suite-emptied", Module: m.Module, Full: full, Emptied: without})
		}
		return items, nil
	})
}

// observe runs the module's tests and reads what they left. What an earlier run left is removed first, so it is never
// taken for this one's.
func observe(ctx context.Context, m module) (string, observed, error) {
	var seen observed
	if err := os.Remove(m.Observed); err != nil && !errors.Is(err, fs.ErrNotExist) {
		return "", seen, err
	}
	full, err := came(ctx, m.Full)
	if err != nil {
		return "", seen, err
	}
	text, err := os.ReadFile(m.Observed)
	if err != nil {
		return "", seen, err
	}
	if err := json.Unmarshal(text, &seen, json.RejectUnknownMembers(true)); err != nil {
		return "", seen, fmt.Errorf("%s: %w", m.Observed, err)
	}
	// "None" is said with an empty list: a list left out was not observed.
	if seen.Reached == nil || seen.Writes == nil {
		return "", seen, fmt.Errorf("%s gives reached and writes, each a list", m.Observed)
	}
	return full, seen, nil
}

func came(ctx context.Context, argv []string) (string, error) {
	code, err := command.Run(ctx, argv)
	if err != nil {
		return "", err
	}
	if code == 0 {
		return "pass", nil
	}
	return "fail", nil
}
