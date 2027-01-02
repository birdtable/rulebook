// Command planner-cases writes the recorded run that gates.command.5 is judged by: what the planner answered to each
// planted condition. It judges nothing.
//
//	planner-cases <config.json>
//
// The config is {"cases": {"dirty": [...], "range": [...], "graph": [...], "global": [...], "unplaced": [...]}}. Each
// command plants its condition, asks the project's planner, undoes the plant and prints {"full": true, "why": "..."}.
package main

import (
	"context"
	"encoding/json/v2"
	"errors"
	"fmt"
	"maps"
	"os"
	"slices"

	"github.com/birdtable/rulebook/checkers/test-records/internal/command"
	"github.com/birdtable/rulebook/checkers/test-records/internal/record"
)

// answer is nil where the planner left a member out, which is not the same as false.
type answer struct {
	Full *bool   `json:"full"`
	Why  *string `json:"why"`
}

type plannerCase struct {
	Item      string `json:"item"`
	Condition string `json:"condition"`
	Full      bool   `json:"full"`
	Why       string `json:"why"`
}

func main() {
	if err := write(context.Background(), os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, "planner-cases: not recorded:", err)
		os.Exit(2)
	}
}

func write(ctx context.Context, args []string) error {
	if len(args) != 1 {
		return errors.New("usage: planner-cases <config.json>")
	}
	text, err := os.ReadFile(args[0])
	if err != nil {
		return err
	}
	var c struct {
		Cases map[string][]string `json:"cases"`
	}
	if err := json.Unmarshal(text, &c, json.RejectUnknownMembers(true)); err != nil {
		return fmt.Errorf("%s: %w", args[0], err)
	}
	return record.Write(ctx, "planner-cases", "planner-cases", args, func() ([]any, error) {
		var items []any
		for _, condition := range slices.Sorted(maps.Keys(c.Cases)) {
			said, err := command.Output(ctx, c.Cases[condition])
			if err != nil {
				return nil, fmt.Errorf("%s: %w", condition, err)
			}
			var got answer
			if err := json.Unmarshal(said, &got, json.RejectUnknownMembers(true)); err != nil {
				return nil, fmt.Errorf("%s: %w", condition, err)
			}
			if got.Full == nil || got.Why == nil {
				return nil, fmt.Errorf("%s: the planner's answer gives full and why", condition)
			}
			items = append(items, plannerCase{Item: "planner-case", Condition: condition, Full: *got.Full, Why: *got.Why})
		}
		return items, nil
	})
}
