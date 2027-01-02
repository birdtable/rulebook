// Command notify-on-change writes the recorded run that daemon.notify.2 is judged by: each pass of the notifier, in the
// order they ran, and what it sent. It judges nothing.
//
//	notify-on-change <setting.json> <passes.jsonl>
//
// setting.json is {"limit": 1, "new_timers": 0}. The project's test of its notifier writes one line a pass: {"subject":
// "disk", "event": "full", "day": "2026-01-02", "bad": true, "before": "ok", "now": "full", "quiet": false, "sent": 1}.
// before is left out where no earlier state could be read.
package main

import (
	"context"
	"errors"
	"fmt"
	"os"

	"github.com/birdtable/rulebook/checkers/test-records/internal/input"
	"github.com/birdtable/rulebook/checkers/test-records/internal/lines"
	"github.com/birdtable/rulebook/checkers/test-records/internal/record"
)

type setting struct {
	Item      string `json:"item"`
	Limit     int    `json:"limit"`
	NewTimers int    `json:"new_timers"`
}

type pass struct {
	Item    string  `json:"item"`
	Subject string  `json:"subject"`
	Event   string  `json:"event"`
	Day     string  `json:"day"`
	Bad     bool    `json:"bad"`
	Before  *string `json:"before,omitzero"`
	Now     string  `json:"now"`
	Quiet   bool    `json:"quiet"`
	Sent    int     `json:"sent"`
}

func main() {
	if err := write(context.Background(), os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, "notify-on-change: not recorded:", err)
		os.Exit(2)
	}
}

func write(ctx context.Context, args []string) error {
	if len(args) != 2 {
		return errors.New("usage: notify-on-change <setting.json> <passes.jsonl>")
	}
	s, err := input.File[setting](args[0])
	if err != nil {
		return err
	}
	return record.Write(ctx, "notify-on-change", "notify-on-change", args, func() ([]any, error) {
		passes, err := lines.Read[pass](args[1])
		if err != nil {
			return nil, err
		}
		s.Item = "notify-setting"
		items := []any{s}
		for _, p := range passes {
			p.Item = "notify-pass"
			items = append(items, p)
		}
		return items, nil
	})
}
