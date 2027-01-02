// Command liveness-apart writes the recorded run that service.health.1 is judged by: what liveness and readiness
// answered with every dependency up, and with each one broken. It judges nothing.
//
//	liveness-apart <config.json>
//
// The config is {"serve": [...], "base": "...", "ready": "/ready", "liveness": "/live", "readiness": "/ready",
// "dependencies": {"database": {"break": [...], "mend": [...]}}}.
package main

import (
	"context"
	"errors"
	"fmt"
	"maps"
	"os"
	"slices"

	"github.com/birdtable/rulebook/checkers/test-records/internal/command"
	"github.com/birdtable/rulebook/checkers/test-records/internal/input"
	"github.com/birdtable/rulebook/checkers/test-records/internal/record"
	"github.com/birdtable/rulebook/checkers/test-records/internal/served"
)

type config struct {
	served.Daemon
	Liveness     string                `json:"liveness"`
	Readiness    string                `json:"readiness"`
	Dependencies map[string]dependency `json:"dependencies"`
}

type dependency struct {
	Break []string `json:"break"`
	Mend  []string `json:"mend"`
}

type health struct {
	Item       string `json:"item"`
	Dependency string `json:"dependency,omitzero"`
	Liveness   int    `json:"liveness"`
	Readiness  int    `json:"readiness"`
}

func (c config) both(ctx context.Context) (health, error) {
	var got health
	alive, err := c.Ask(ctx, served.Request{Method: "GET", Route: c.Liveness})
	if err != nil {
		return got, err
	}
	ready, err := c.Ask(ctx, served.Request{Method: "GET", Route: c.Readiness})
	got.Liveness, got.Readiness = alive.Status, ready.Status
	return got, err
}

// without asks both with one dependency broken, and mends it again.
func (c config) without(ctx context.Context, d dependency) (got health, err error) {
	defer func() {
		_, mending := command.Output(ctx, d.Mend)
		err = errors.Join(err, mending)
	}()
	if _, err = command.Output(ctx, d.Break); err != nil {
		return got, err
	}
	return c.both(ctx)
}

func main() {
	if err := write(context.Background(), os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, "liveness-apart: not recorded:", err)
		os.Exit(2)
	}
}

func write(ctx context.Context, args []string) error {
	if len(args) != 1 {
		return errors.New("usage: liveness-apart <config.json>")
	}
	c, err := input.File[config](args[0])
	if err != nil {
		return err
	}
	return record.Write(ctx, "liveness-apart", "liveness-apart", args, func() ([]any, error) {
		stop, err := c.Start(ctx)
		if err != nil {
			return nil, err
		}
		defer stop()
		up, err := c.both(ctx)
		if err != nil {
			return nil, err
		}
		up.Item = "up"
		items := []any{up}
		for _, name := range slices.Sorted(maps.Keys(c.Dependencies)) {
			got, err := c.without(ctx, c.Dependencies[name])
			if err != nil {
				return nil, fmt.Errorf("%s: %w", name, err)
			}
			got.Item, got.Dependency = "broken", name
			items = append(items, got)
		}
		return items, nil
	})
}
