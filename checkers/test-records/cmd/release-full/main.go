// Command release-full writes the recorded run that tests.selection.12 is judged by: each release in order, and whether it ran in full. It judges nothing.
//
//	release-full <releases.jsonl>
//
// The file is one line a release, the oldest first: {"tag": "v1.0.0", "full": true}.
package main

import (
	"context"
	"errors"
	"fmt"
	"os"

	"github.com/birdtable/rulebook/checkers/test-records/internal/lines"
	"github.com/birdtable/rulebook/checkers/test-records/internal/record"
)

type released struct {
	Item string `json:"item"`
	Tag  string `json:"tag"`
	Full bool   `json:"full"`
}

func main() {
	if err := write(context.Background(), os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, "release-full: not recorded:", err)
		os.Exit(2)
	}
}

func write(ctx context.Context, args []string) error {
	if len(args) != 1 {
		return errors.New("usage: release-full <releases.jsonl>")
	}
	return record.Write(ctx, "release-full", "release-full", args, func() ([]any, error) {
		got, err := lines.Read[released](args[0])
		if err != nil {
			return nil, err
		}
		items := make([]any, len(got))
		for i := range got {
			got[i].Item = "release-run"
			items[i] = got[i]
		}
		return items, nil
	})
}
