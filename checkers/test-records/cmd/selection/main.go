// Command selection writes the recorded run that tests.selection.2 is judged by: what the selector answered on the
// tree as it is, and again with one path planted that it cannot place. It judges nothing.
//
//	selection <config.json>
//
// The config is {"select": [...], "plant": "planted.unknown"}. select prints {"changed": [...], "unplaced": [...],
// "chosen": [...], "all": [...], "reasons": [...]}, where reasons names each unplaced path. plant is a path below the
// current folder that is no file yet: the writer makes it for the second run and removes it.
package main

import (
	"context"
	"encoding/json/v2"
	"errors"
	"fmt"
	"os"
	"path/filepath"

	"github.com/birdtable/rulebook/checkers/test-records/internal/command"
	"github.com/birdtable/rulebook/checkers/test-records/internal/record"
)

type selected struct {
	Item     string   `json:"item"`
	Changed  []string `json:"changed"`
	Unplaced []string `json:"unplaced"`
	Chosen   []string `json:"chosen"`
	All      []string `json:"all"`
	Reasons  []string `json:"reasons"`
}

func ask(ctx context.Context, item string, argv []string) (selected, error) {
	var got selected
	said, err := command.Output(ctx, argv)
	if err != nil {
		return got, err
	}
	if err := json.Unmarshal(said, &got, json.RejectUnknownMembers(true)); err != nil {
		return got, fmt.Errorf("the selector's answer: %w", err)
	}
	if got.Changed == nil || got.Unplaced == nil || got.Chosen == nil || got.All == nil || got.Reasons == nil {
		return got, errors.New("the selector's answer gives changed, unplaced, chosen, all and reasons, each a list")
	}
	got.Item = item
	return got, nil
}

// withPlant asks the selector while path is a new file, which is removed again. A file that is there is not touched.
func withPlant(ctx context.Context, path string, argv []string) (got selected, err error) {
	file, err := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o644)
	if err != nil {
		return got, err
	}
	defer func() { err = errors.Join(err, os.Remove(path)) }()
	if err := file.Close(); err != nil {
		return got, err
	}
	return ask(ctx, "planted", argv)
}

func main() {
	if err := write(context.Background(), os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, "selection: not recorded:", err)
		os.Exit(2)
	}
}

func write(ctx context.Context, args []string) error {
	if len(args) != 1 {
		return errors.New("usage: selection <config.json>")
	}
	text, err := os.ReadFile(args[0])
	if err != nil {
		return err
	}
	var c struct {
		Select []string `json:"select"`
		Plant  string   `json:"plant"`
	}
	if err := json.Unmarshal(text, &c, json.RejectUnknownMembers(true)); err != nil {
		return fmt.Errorf("%s: %w", args[0], err)
	}
	if !filepath.IsLocal(c.Plant) {
		return fmt.Errorf("plant %q is not a path below this folder", c.Plant)
	}
	return record.Write(ctx, "selection", "selection", args, func() ([]any, error) {
		first, err := ask(ctx, "selection", c.Select)
		if err != nil {
			return nil, err
		}
		planted, err := withPlant(ctx, c.Plant, c.Select)
		if err != nil {
			return nil, err
		}
		return []any{first, planted}, nil
	})
}
