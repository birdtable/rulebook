// Command unvouched-refused writes the recorded run that service.authz.8 is judged by: each route of the catalogue that
// is not public, and each route it lacks, asked with nothing that vouches for the caller. It judges nothing.
//
//	unvouched-refused <config.json>
//
// The config is {"serve": [...], "base": "...", "ready": "/ready", "catalogue": "access.json", "list": [...],
// "refusals": ["401", "403"], "paths": {"/jobs/{id}": "/jobs/1"}, "uncatalogued": [{"method": "GET", "route": "/x"}],
// "requests": [{"method": "GET", "route": "/jobs", "headers": {...}, "listener": "own", "identities": 1}],
// "listeners": {"tcp": "http://127.0.0.1:8100"}}. requests holds one that is vouched for and answered.
package main

import (
	"context"
	"errors"
	"fmt"
	"os"
	"slices"
	"strings"

	"github.com/birdtable/rulebook/checkers/test-records/internal/catalogue"
	"github.com/birdtable/rulebook/checkers/test-records/internal/input"
	"github.com/birdtable/rulebook/checkers/test-records/internal/listeners"
	"github.com/birdtable/rulebook/checkers/test-records/internal/record"
	"github.com/birdtable/rulebook/checkers/test-records/internal/served"
)

type config struct {
	served.Daemon
	catalogue.Source
	Refusals     []string          `json:"refusals"`
	Paths        map[string]string `json:"paths"`
	Uncatalogued []served.Request  `json:"uncatalogued"`
	Requests     []listeners.Asked `json:"requests"`
	Listeners    map[string]string `json:"listeners"`
}

type refusals struct {
	Item     string   `json:"item"`
	Statuses []string `json:"statuses"`
}

type answered struct {
	Item   string `json:"item"`
	Method string `json:"method"`
	Route  string `json:"route"`
	Status int    `json:"status"`
}

func main() {
	if err := write(context.Background(), os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, "unvouched-refused: not recorded:", err)
		os.Exit(2)
	}
}

func write(ctx context.Context, args []string) error {
	if len(args) != 1 {
		return errors.New("usage: unvouched-refused <config.json>")
	}
	c, err := input.File[config](args[0])
	if err != nil {
		return err
	}
	return record.Write(ctx, "unvouched-refused", "unvouched-refused", args, func() ([]any, error) {
		stop, err := c.Start(ctx)
		if err != nil {
			return nil, err
		}
		defer stop()
		committed, err := c.Read(ctx)
		if err != nil {
			return nil, err
		}
		items := []any{committed, refusals{Item: "refusals", Statuses: c.Refusals}}
		for _, entry := range committed.Routes {
			if slices.Contains(committed.Public, entry) {
				continue
			}
			method, route, _ := strings.Cut(entry, " ")
			got, err := c.Ask(ctx, served.Request{Method: method, Route: route, Path: c.Paths[route]})
			if err != nil {
				return nil, err
			}
			items = append(items, answered{Item: "unvouched", Method: method, Route: route, Status: got.Status})
		}
		for _, r := range c.Uncatalogued {
			got, err := c.Ask(ctx, r)
			if err != nil {
				return nil, err
			}
			items = append(items, answered{Item: "uncatalogued", Method: r.Method, Route: r.Route, Status: got.Status})
		}
		vouched, err := listeners.Send(ctx, c.Daemon, c.Listeners, c.Requests)
		return append(items, vouched...), err
	})
}
