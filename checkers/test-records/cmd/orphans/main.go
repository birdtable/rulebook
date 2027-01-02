// Command orphans writes the recorded run that daemon.lifecycle.6 is judged by: what was planted before a start, and
// what is still there after it. It judges nothing.
//
//	orphans <config.json>
//
// The config is {"kinds": ["lock", "unit", "id", "socket", "temp"], "start": [...], "orphans": [{"kind": "lock",
// "id": "a.lock", "owned": false, "plant": [...], "there": [...]}]}. plant leaves the thing as an earlier run would;
// there ends with 0 where it is and 1 where it is not; start is the program's start, which ends with 0.
package main

import (
	"context"
	"errors"
	"fmt"
	"os"

	"github.com/birdtable/rulebook/checkers/test-records/internal/command"
	"github.com/birdtable/rulebook/checkers/test-records/internal/input"
	"github.com/birdtable/rulebook/checkers/test-records/internal/record"
)

type config struct {
	Kinds   []string  `json:"kinds"`
	Start   []string  `json:"start"`
	Orphans []planted `json:"orphans"`
}

type planted struct {
	Kind  string   `json:"kind"`
	ID    string   `json:"id"`
	Owned bool     `json:"owned"`
	Plant []string `json:"plant"`
	There []string `json:"there"`
}

type kinds struct {
	Item  string   `json:"item"`
	Kinds []string `json:"kinds"`
}

type orphan struct {
	Item   string `json:"item"`
	Kind   string `json:"kind"`
	ID     string `json:"id"`
	Owned  bool   `json:"owned"`
	Before bool   `json:"before"`
	After  bool   `json:"after"`
}

func done(ctx context.Context, argv []string) error {
	code, err := command.Run(ctx, argv)
	if err == nil && code != 0 {
		err = fmt.Errorf("%q: exit %d", argv, code)
	}
	return err
}

func there(ctx context.Context, argv []string) (bool, error) {
	code, err := command.Run(ctx, argv)
	if err == nil && code > 1 {
		err = fmt.Errorf("%q: exit %d says neither there nor gone", argv, code)
	}
	return code == 0, err
}

func main() {
	if err := write(context.Background(), os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, "orphans: not recorded:", err)
		os.Exit(2)
	}
}

func write(ctx context.Context, args []string) error {
	if len(args) != 1 {
		return errors.New("usage: orphans <config.json>")
	}
	c, err := input.File[config](args[0])
	if err != nil {
		return err
	}
	return record.Write(ctx, "orphans", "orphans", args, func() ([]any, error) {
		found := make([]orphan, len(c.Orphans))
		for i, p := range c.Orphans {
			if err := done(ctx, p.Plant); err != nil {
				return nil, fmt.Errorf("plant %s: %w", p.ID, err)
			}
			found[i] = orphan{Item: "orphan", Kind: p.Kind, ID: p.ID, Owned: p.Owned}
		}
		for i, p := range c.Orphans {
			before, err := there(ctx, p.There)
			if err != nil {
				return nil, err
			}
			found[i].Before = before
		}
		if err := done(ctx, c.Start); err != nil {
			return nil, fmt.Errorf("start: %w", err)
		}
		items := []any{kinds{Item: "state-kinds", Kinds: c.Kinds}}
		for i, p := range c.Orphans {
			after, err := there(ctx, p.There)
			if err != nil {
				return nil, err
			}
			found[i].After = after
			items = append(items, found[i])
		}
		return items, nil
	})
}
