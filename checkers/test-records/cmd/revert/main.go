// Command revert writes the recorded run that daemon.lifecycle.1 is judged by: a candidate built to fail replaced the
// running program, and what runs when the window has ended. It judges nothing.
//
//	revert <config.json>
//
// The config is {"previous": "bin/old", "tried": "bin/broken", "running": "bin/app", "replace": [...],
// "window_ms": 5000}. replace puts tried in the place of running with the project's own replacer and returns when the
// replacer is done; its exit code says nothing. The three paths are files, told apart by their digests.
package main

import (
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"os"
	"time"

	"github.com/birdtable/rulebook/checkers/test-records/internal/command"
	"github.com/birdtable/rulebook/checkers/test-records/internal/input"
	"github.com/birdtable/rulebook/checkers/test-records/internal/record"
)

type config struct {
	Previous string   `json:"previous"`
	Tried    string   `json:"tried"`
	Running  string   `json:"running"`
	Replace  []string `json:"replace"`
	WindowMS int64    `json:"window_ms"`
}

type replaced struct {
	Item     string `json:"item"`
	Previous string `json:"previous"`
	Tried    string `json:"tried"`
	Running  string `json:"running"`
	WindowMS int64  `json:"window_ms"`
	TookMS   int64  `json:"took_ms"`
}

func digest(path string) (string, error) {
	data, err := os.ReadFile(path)
	return fmt.Sprintf("sha256:%x", sha256.Sum256(data)), err
}

func main() {
	if err := write(context.Background(), os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, "revert: not recorded:", err)
		os.Exit(2)
	}
}

func write(ctx context.Context, args []string) error {
	if len(args) != 1 {
		return errors.New("usage: revert <config.json>")
	}
	c, err := input.File[config](args[0])
	if err != nil {
		return err
	}
	return record.Write(ctx, "revert", "revert", args, func() ([]any, error) {
		got := replaced{Item: "failed-replacement", WindowMS: c.WindowMS}
		var err error
		if got.Previous, err = digest(c.Previous); err != nil {
			return nil, err
		}
		if got.Tried, err = digest(c.Tried); err != nil {
			return nil, err
		}
		began := time.Now()
		if _, err := command.Run(ctx, c.Replace); err != nil {
			return nil, err
		}
		took := time.Since(began)
		got.TookMS = took.Milliseconds()
		select {
		case <-time.After(time.Duration(c.WindowMS)*time.Millisecond - took):
		case <-ctx.Done():
			return nil, ctx.Err()
		}
		if got.Running, err = digest(c.Running); err != nil {
			return nil, err
		}
		return []any{got}, nil
	})
}
