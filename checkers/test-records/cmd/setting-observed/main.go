// Command setting-observed writes the recorded run that gates.plants.11 is judged by: what the thing emitted with each
// setting, again, and with the setting changed. It judges nothing.
//
//	setting-observed <config.json>
//
// The config is {"settings": {"lint.max-lines": {"probe": [...], "change": [...], "restore": [...]}}}. probe boots the
// thing and prints what it emitted; change changes the setting and restore puts it back.
package main

import (
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"maps"
	"os"
	"slices"

	"github.com/birdtable/rulebook/checkers/test-records/internal/command"
	"github.com/birdtable/rulebook/checkers/test-records/internal/input"
	"github.com/birdtable/rulebook/checkers/test-records/internal/record"
)

type config struct {
	Settings map[string]setting `json:"settings"`
}

type setting struct {
	Probe   []string `json:"probe"`
	Change  []string `json:"change"`
	Restore []string `json:"restore"`
}

type probed struct {
	Item    string `json:"item"`
	Setting string `json:"setting"`
	Emitted string `json:"emitted"`
	Repeat  string `json:"repeat"`
	Changed string `json:"changed"`
}

func observe(ctx context.Context, s setting) (got probed, err error) {
	got.Item = "setting-probe"
	if got.Emitted, err = emitted(ctx, s.Probe); err != nil {
		return got, err
	}
	if got.Repeat, err = emitted(ctx, s.Probe); err != nil {
		return got, err
	}
	// What a change left half done is restored all the same.
	defer func() {
		_, restoring := command.Output(ctx, s.Restore)
		err = errors.Join(err, restoring)
	}()
	if _, err = command.Output(ctx, s.Change); err != nil {
		return got, err
	}
	got.Changed, err = emitted(ctx, s.Probe)
	return got, err
}

func emitted(ctx context.Context, probe []string) (string, error) {
	said, err := command.Output(ctx, probe)
	return fmt.Sprintf("sha256:%x", sha256.Sum256(said)), err
}

func main() {
	if err := write(context.Background(), os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, "setting-observed: not recorded:", err)
		os.Exit(2)
	}
}

func write(ctx context.Context, args []string) error {
	if len(args) != 1 {
		return errors.New("usage: setting-observed <config.json>")
	}
	c, err := input.File[config](args[0])
	if err != nil {
		return err
	}
	return record.Write(ctx, "setting-observed", "setting-observed", args, func() ([]any, error) {
		var items []any
		for _, name := range slices.Sorted(maps.Keys(c.Settings)) {
			got, err := observe(ctx, c.Settings[name])
			if err != nil {
				return nil, fmt.Errorf("%s: %w", name, err)
			}
			got.Setting = name
			items = append(items, got)
		}
		return items, nil
	})
}
