// Command skips writes the recorded run that tests.selection.9 is judged by: each unit a run skipped, with what was compared. It judges nothing.
//
//	skips <skips.jsonl>
//
// The project's runner writes one line a unit it skipped: {"unit": "b_test", "inputs": ["b.go"], "tree": "<git tree>",
// "why": "unchanged"}. why is unchanged or tier.
package main

import (
	"context"
	"errors"
	"fmt"
	"os"

	"github.com/birdtable/rulebook/checkers/test-records/internal/lines"
	"github.com/birdtable/rulebook/checkers/test-records/internal/record"
)

type skipped struct {
	Item   string   `json:"item"`
	Unit   string   `json:"unit"`
	Inputs []string `json:"inputs"`
	Tree   string   `json:"tree"`
	Why    string   `json:"why"`
}

func main() {
	if err := write(context.Background(), os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, "skips: not recorded:", err)
		os.Exit(2)
	}
}

func write(ctx context.Context, args []string) error {
	if len(args) != 1 {
		return errors.New("usage: skips <skips.jsonl>")
	}
	return record.Write(ctx, "skips", "skips", args, func() ([]any, error) {
		got, err := lines.Read[skipped](args[0])
		if err != nil {
			return nil, err
		}
		items := make([]any, len(got))
		for i := range got {
			got[i].Item = "skip"
			if got[i].Inputs == nil {
				got[i].Inputs = []string{}
			}
			items[i] = got[i]
		}
		return items, nil
	})
}
