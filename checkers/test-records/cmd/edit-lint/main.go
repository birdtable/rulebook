// Command edit-lint writes the recorded run that ts.lint-config.4 is judged by: how long the lint of each edited file
// takes, with its engine. It judges nothing.
//
//	edit-lint <config.json>
//
// The config is {"files": [{"file": "src/a.ts", "engine": "eslint", "warm": true, "typed": false,
// "command": ["eslint_d", "src/a.ts"]}]}. Whether the engine was warm and whether the lint reads types is the
// project's word; the time is measured. Whether the engine is slow to start is never the project's word: oxlint and
// biome are not, and eslint and any engine not named here are, so they have to run warm. A lint that finds something (exit 1) is
// timed like any other, and any other exit but 0 ends the writer.
package main

import (
	"context"
	"encoding/json/v2"
	"errors"
	"fmt"
	"os"
	"slices"
	"time"

	"github.com/birdtable/rulebook/checkers/test-records/internal/command"
	"github.com/birdtable/rulebook/checkers/test-records/internal/record"
)

type lint struct {
	File    string   `json:"file"`
	Engine  string   `json:"engine"`
	Warm    bool     `json:"warm"`
	Typed   bool     `json:"typed"`
	Command []string `json:"command"`
}

type timed struct {
	Item      string `json:"item"`
	File      string `json:"file"`
	Engine    string `json:"engine"`
	SlowStart bool   `json:"slow-start"`
	Warm      bool   `json:"warm"`
	Typed     bool   `json:"typed"`
	Millis    int64  `json:"millis"`
}

// startsFast are the engines that may run cold.
var startsFast = []string{"oxlint", "biome"}

func main() {
	if err := write(context.Background(), os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, "edit-lint: not recorded:", err)
		os.Exit(2)
	}
}

func write(ctx context.Context, args []string) error {
	if len(args) != 1 {
		return errors.New("usage: edit-lint <config.json>")
	}
	text, err := os.ReadFile(args[0])
	if err != nil {
		return err
	}
	var c struct {
		Files []lint `json:"files"`
	}
	if err := json.Unmarshal(text, &c, json.RejectUnknownMembers(true)); err != nil {
		return fmt.Errorf("%s: %w", args[0], err)
	}
	return record.Write(ctx, "edit-lint", "edit-lint", args, func() ([]any, error) {
		var items []any
		for _, l := range c.Files {
			if l.Engine == "" {
				return nil, fmt.Errorf("%s: no engine", l.File)
			}
			if _, err := os.Stat(l.File); err != nil {
				return nil, err
			}
			began := time.Now()
			code, err := command.Run(ctx, l.Command)
			if err != nil {
				return nil, err
			}
			millis := time.Since(began).Milliseconds()
			if code > 1 {
				return nil, fmt.Errorf("the lint of %s ended with %d: it did not lint", l.File, code)
			}
			items = append(items, timed{Item: "edit-lint", File: l.File, Engine: l.Engine,
				SlowStart: !slices.Contains(startsFast, l.Engine), Warm: l.Warm, Typed: l.Typed, Millis: millis})
		}
		return items, nil
	})
}
