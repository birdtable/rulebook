// Command declared-status writes the recorded run that service.contract.6 is judged by: the statuses each operation of
// the contract declares, and what each was answered with. It judges nothing.
//
//	declared-status <config.json>
//
// The config is {"serve": [...], "base": "...", "ready": "/ready", "contract": "openapi.json", "operations": [...],
// "calls": [{"operation": "getJob", "method": "GET", "route": "/jobs/{id}", "path": "/jobs/1"}]}. operations prints the
// contract's {"getJob": ["200", "404"]}.
package main

import (
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"maps"
	"os"
	"path/filepath"
	"slices"

	"github.com/birdtable/rulebook/checkers/test-records/internal/input"
	"github.com/birdtable/rulebook/checkers/test-records/internal/record"
	"github.com/birdtable/rulebook/checkers/test-records/internal/served"
)

type config struct {
	served.Daemon
	Contract   string   `json:"contract"`
	Operations []string `json:"operations"`
	Calls      []struct {
		served.Request
		Operation string `json:"operation"`
	} `json:"calls"`
}

type contract struct {
	Item   string `json:"item"`
	Path   string `json:"path"`
	Digest string `json:"digest"`
}

type declared struct {
	Item      string   `json:"item"`
	Operation string   `json:"operation"`
	Statuses  []string `json:"statuses"`
}

type answered struct {
	Item      string `json:"item"`
	Operation string `json:"operation"`
	Status    int    `json:"status"`
}

func main() {
	if err := write(context.Background(), os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, "declared-status: not recorded:", err)
		os.Exit(2)
	}
}

func write(ctx context.Context, args []string) error {
	if len(args) != 1 {
		return errors.New("usage: declared-status <config.json>")
	}
	c, err := input.File[config](args[0])
	if err != nil {
		return err
	}
	return record.Write(ctx, "declared-status", "declared-status", args, func() ([]any, error) {
		stop, err := c.Start(ctx)
		if err != nil {
			return nil, err
		}
		defer stop()
		if !filepath.IsLocal(c.Contract) {
			return nil, fmt.Errorf("contract %q is not a path below this folder", c.Contract)
		}
		data, err := os.ReadFile(c.Contract)
		if err != nil {
			return nil, err
		}
		items := []any{contract{Item: "contract", Path: c.Contract, Digest: fmt.Sprintf("sha256:%x", sha256.Sum256(data))}}
		operations, err := input.Answer[map[string][]string](ctx, c.Operations)
		if err != nil {
			return nil, err
		}
		for _, name := range slices.Sorted(maps.Keys(operations)) {
			items = append(items, declared{Item: "declared", Operation: name, Statuses: operations[name]})
		}
		for _, call := range c.Calls {
			got, err := c.Ask(ctx, call.Request)
			if err != nil {
				return nil, err
			}
			items = append(items, answered{Item: "answered", Operation: call.Operation, Status: got.Status})
		}
		return items, nil
	})
}
