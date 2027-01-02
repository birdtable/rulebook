// Command journal-prefix writes the recorded run that daemon.logging.2 is judged by: the lines a program printed with
// JOURNAL_STREAM set and without it, and how many of each start with a priority. It judges nothing.
//
//	journal-prefix <program> [<argument>...]
//
// The program is run twice. Its stdout and stderr are both read as journal lines.
package main

import (
	"context"
	"errors"
	"fmt"
	"os"
	"regexp"
	"strings"

	"github.com/birdtable/rulebook/checkers/test-records/internal/command"
	"github.com/birdtable/rulebook/checkers/test-records/internal/record"
)

var priority = regexp.MustCompile(`^<[0-7]>`)

type journal struct {
	Item      string `json:"item"`
	StreamSet bool   `json:"stream_set"`
	Lines     int    `json:"lines"`
	Prefixed  int    `json:"prefixed"`
}

func stream(set bool) error {
	if set {
		return os.Setenv("JOURNAL_STREAM", "8:1")
	}
	return os.Unsetenv("JOURNAL_STREAM")
}

func main() {
	if err := write(context.Background(), os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, "journal-prefix: not recorded:", err)
		os.Exit(2)
	}
}

func write(ctx context.Context, args []string) error {
	if len(args) == 0 {
		return errors.New("usage: journal-prefix <program> [<argument>...]")
	}
	return record.Write(ctx, "journal-prefix", "journal-prefix", args, func() ([]any, error) {
		var items []any
		for _, set := range []bool{true, false} {
			if err := stream(set); err != nil {
				return nil, err
			}
			said, err := command.Combined(ctx, args)
			if err != nil {
				return nil, err
			}
			got := journal{Item: "journal-lines", StreamSet: set}
			for line := range strings.Lines(string(said)) {
				got.Lines++
				if priority.MatchString(line) {
					got.Prefixed++
				}
			}
			items = append(items, got)
		}
		return items, nil
	})
}
