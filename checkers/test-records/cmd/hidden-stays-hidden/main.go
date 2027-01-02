// Command hidden-stays-hidden writes the recorded run that service.authz.14 is judged by: what a caller's lists
// returned, what reading one item answered, and how each refusal of a route answered. It judges nothing.
//
//	hidden-stays-hidden <config.json>
//
// The config is {"serve": [...], "base": "...", "ready": "/ready", "lists": [{"method": "GET", "route": "/jobs",
// "headers": {...}, "allowed": ["1"], "hidden": ["2"]}], "reads": [{"id": "2", "method": "GET", "route":
// "/jobs/{id}", "path": "/jobs/2", "headers": {...}}], "refusals": [{"state": "exists", "method": "POST", "route":
// "/jobs/{id}", "path": "/jobs/2"}]}. A list answers a JSON list of ids.
package main

import (
	"context"
	"encoding/json/v2"
	"errors"
	"fmt"
	"os"

	"github.com/birdtable/rulebook/checkers/test-records/internal/input"
	"github.com/birdtable/rulebook/checkers/test-records/internal/record"
	"github.com/birdtable/rulebook/checkers/test-records/internal/served"
)

type config struct {
	served.Daemon
	Lists []struct {
		served.Request
		Allowed []string `json:"allowed"`
		Hidden  []string `json:"hidden"`
	} `json:"lists"`
	Reads []struct {
		served.Request
		ID string `json:"id"`
	} `json:"reads"`
	Refusals []struct {
		served.Request
		State string `json:"state"`
	} `json:"refusals"`
}

type listed struct {
	Item     string   `json:"item"`
	Method   string   `json:"method"`
	Route    string   `json:"route"`
	Status   int      `json:"status"`
	Allowed  []string `json:"allowed"`
	Hidden   []string `json:"hidden"`
	Returned []string `json:"returned"`
}

type single struct {
	Item   string `json:"item"`
	ID     string `json:"id"`
	Status int    `json:"status"`
}

type refusal struct {
	Item   string `json:"item"`
	Method string `json:"method"`
	Route  string `json:"route"`
	State  string `json:"state"`
	Status int    `json:"status"`
	Body   string `json:"body"`
}

func main() {
	if err := write(context.Background(), os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, "hidden-stays-hidden: not recorded:", err)
		os.Exit(2)
	}
}

func write(ctx context.Context, args []string) error {
	if len(args) != 1 {
		return errors.New("usage: hidden-stays-hidden <config.json>")
	}
	c, err := input.File[config](args[0])
	if err != nil {
		return err
	}
	return record.Write(ctx, "hidden-stays-hidden", "hidden-stays-hidden", args, func() ([]any, error) {
		stop, err := c.Start(ctx)
		if err != nil {
			return nil, err
		}
		defer stop()
		var items []any
		for _, l := range c.Lists {
			got, err := c.Ask(ctx, l.Request)
			if err != nil {
				return nil, err
			}
			returned := []string{}
			if got.Status == 200 {
				if err := json.Unmarshal(got.Body, &returned); err != nil {
					return nil, fmt.Errorf("%s answers a list of ids: %w", l.Route, err)
				}
			}
			items = append(items, listed{Item: "list", Method: l.Method, Route: l.Route, Status: got.Status,
				Allowed: l.Allowed, Hidden: l.Hidden, Returned: returned})
		}
		for _, r := range c.Reads {
			got, err := c.Ask(ctx, r.Request)
			if err != nil {
				return nil, err
			}
			items = append(items, single{Item: "single-read", ID: r.ID, Status: got.Status})
		}
		for _, r := range c.Refusals {
			got, err := c.Ask(ctx, r.Request)
			if err != nil {
				return nil, err
			}
			items = append(items, refusal{Item: "refusal", Method: r.Method, Route: r.Route, State: r.State,
				Status: got.Status, Body: got.BodyDigest()})
		}
		return items, nil
	})
}
