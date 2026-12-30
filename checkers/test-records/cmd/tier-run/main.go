// Command tier-run writes the recorded run that gates.command.4 is judged by: what the planner chose for each tier,
// every test there is, and what the tier ran. It judges nothing.
//
//	tier-run <config.json>
//
// The config is {"all": [...], "tiers": {"fast": {"choose": [...], "run": [...], "ran": "ran.txt"}}}. A tier is fast,
// land, full or release. all and choose print one test a line. run runs the tier and leaves in ran one line a test it
// ran; a failing test does not stop the record.
package main

import (
	"context"
	"encoding/json/v2"
	"errors"
	"fmt"
	"io/fs"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"github.com/birdtable/rulebook/checkers/test-records/internal/command"
	"github.com/birdtable/rulebook/checkers/test-records/internal/record"
)

type tier struct {
	Choose []string `json:"choose"`
	Run    []string `json:"run"`
	Ran    string   `json:"ran"`
}

type tierRun struct {
	Item   string   `json:"item"`
	Tier   string   `json:"tier"`
	Chosen []string `json:"chosen"`
	All    []string `json:"all"`
	Ran    []string `json:"ran"`
}

func names(ctx context.Context, argv []string) ([]string, error) {
	said, err := command.Output(ctx, argv)
	return list(said), err
}

// list is the lines of text that are not blank, and is never null.
func list(text []byte) []string {
	out := []string{}
	for line := range strings.Lines(string(text)) {
		if line = strings.TrimSpace(line); line != "" {
			out = append(out, line)
		}
	}
	return out
}

func main() {
	if err := write(context.Background(), os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, "tier-run: not recorded:", err)
		os.Exit(2)
	}
}

func write(ctx context.Context, args []string) error {
	if len(args) != 1 {
		return errors.New("usage: tier-run <config.json>")
	}
	text, err := os.ReadFile(args[0])
	if err != nil {
		return err
	}
	var c struct {
		All   []string        `json:"all"`
		Tiers map[string]tier `json:"tiers"`
	}
	if err := json.Unmarshal(text, &c, json.RejectUnknownMembers(true)); err != nil {
		return fmt.Errorf("%s: %w", args[0], err)
	}
	return record.Write(ctx, "tier-run", "tier-run", args, func() ([]any, error) {
		all, err := names(ctx, c.All)
		if err != nil {
			return nil, err
		}
		var items []any
		for _, name := range slices.Sorted(maps.Keys(c.Tiers)) {
			t := c.Tiers[name]
			if !filepath.IsLocal(t.Ran) {
				return nil, fmt.Errorf("%s: ran %q is not a path below this folder", name, t.Ran)
			}
			chosen, err := names(ctx, t.Choose)
			if err != nil {
				return nil, fmt.Errorf("%s: %w", name, err)
			}
			// What an earlier run left is never taken for this one's.
			if err := os.Remove(t.Ran); err != nil && !errors.Is(err, fs.ErrNotExist) {
				return nil, err
			}
			if _, err := command.Run(ctx, t.Run); err != nil {
				return nil, fmt.Errorf("%s: %w", name, err)
			}
			ran, err := os.ReadFile(t.Ran)
			if err != nil {
				return nil, fmt.Errorf("%s: %w", name, err)
			}
			items = append(items, tierRun{Item: "tier-run", Tier: name, Chosen: chosen, All: all, Ran: list(ran)})
		}
		return items, nil
	})
}
