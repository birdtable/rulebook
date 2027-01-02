// Command run-once writes the recorded run that tests.selection.7 is judged by: each unit a run ran, and on which tree and system. It judges nothing.
//
//	run-once <runs.jsonl>
//
// The project's runner writes one line a unit it ran: {"unit": "a_test", "tree": "<git tree>", "system": "linux"},
// with "admission": true for a run that admits a new test.
package main

import (
	"context"
	"errors"
	"fmt"
	"os"

	"github.com/birdtable/rulebook/checkers/test-records/internal/lines"
	"github.com/birdtable/rulebook/checkers/test-records/internal/record"
)

type ran struct {
	Item      string `json:"item"`
	Unit      string `json:"unit"`
	Tree      string `json:"tree"`
	System    string `json:"system"`
	Admission bool   `json:"admission,omitzero"`
}

func main() {
	if err := write(context.Background(), os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, "run-once: not recorded:", err)
		os.Exit(2)
	}
}

func write(ctx context.Context, args []string) error {
	if len(args) != 1 {
		return errors.New("usage: run-once <runs.jsonl>")
	}
	return record.Write(ctx, "run-once", "run-once", args, func() ([]any, error) {
		got, err := lines.Read[ran](args[0])
		if err != nil {
			return nil, err
		}
		items := make([]any, len(got))
		for i := range got {
			got[i].Item = "run"
			items[i] = got[i]
		}
		return items, nil
	})
}
