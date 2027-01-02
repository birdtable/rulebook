// Command hidden-refused writes the recorded run that service.authz.4 is judged by: each action a page hides, asked of
// the server by a caller who sees it and by one who does not. It judges nothing.
//
//	hidden-refused <config.json>
//
// The config is {"serve": [...], "base": "http://127.0.0.1:8099", "ready": "/ready", "catalogue": "access.json",
// "list": [...], "refusals": ["403", "404"], "shown": {"Cookie": "..."}, "hidden": {"Cookie": "..."},
// "actions": [{"action": "delete", "method": "POST", "route": "/jobs/{id}", "path": "/jobs/1"}]}.
package main

import (
	"context"
	"errors"
	"fmt"
	"os"

	"github.com/birdtable/rulebook/checkers/test-records/internal/catalogue"
	"github.com/birdtable/rulebook/checkers/test-records/internal/input"
	"github.com/birdtable/rulebook/checkers/test-records/internal/record"
	"github.com/birdtable/rulebook/checkers/test-records/internal/served"
)

type config struct {
	served.Daemon
	catalogue.Source
	Refusals []string          `json:"refusals"`
	Shown    map[string]string `json:"shown"`
	Hidden   map[string]string `json:"hidden"`
	Actions  []action          `json:"actions"`
}

type action struct {
	Action string `json:"action"`
	served.Request
}

type refusals struct {
	Item     string   `json:"item"`
	Statuses []string `json:"statuses"`
}

type tried struct {
	Item   string `json:"item"`
	Action string `json:"action"`
	Method string `json:"method,omitzero"`
	Route  string `json:"route,omitzero"`
	Status int    `json:"status"`
}

// head is the catalogue and the statuses the project calls a refusal.
func (c config) head(ctx context.Context) ([]any, error) {
	committed, err := c.Read(ctx)
	return []any{committed, refusals{Item: "refusals", Statuses: c.Refusals}}, err
}

func main() {
	if err := write(context.Background(), os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, "hidden-refused: not recorded:", err)
		os.Exit(2)
	}
}

func write(ctx context.Context, args []string) error {
	if len(args) != 1 {
		return errors.New("usage: hidden-refused <config.json>")
	}
	c, err := input.File[config](args[0])
	if err != nil {
		return err
	}
	return record.Write(ctx, "hidden-refused", "hidden-refused", args, func() ([]any, error) {
		stop, err := c.Start(ctx)
		if err != nil {
			return nil, err
		}
		defer stop()
		items, err := c.head(ctx)
		if err != nil {
			return nil, err
		}
		for _, a := range c.Actions {
			for _, as := range []struct {
				item    string
				headers map[string]string
			}{{"shown-action", c.Shown}, {"hidden-action", c.Hidden}} {
				asked := a.Request
				asked.Headers = as.headers
				got, err := c.Ask(ctx, asked)
				if err != nil {
					return nil, err
				}
				item := tried{Item: as.item, Action: a.Action, Status: got.Status}
				if as.item == "hidden-action" {
					item.Method, item.Route = a.Method, a.Route
				}
				items = append(items, item)
			}
		}
		return items, nil
	})
}
