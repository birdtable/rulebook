// Package listeners sends a daemon the requests that show on which listener it takes an identity.
package listeners

import (
	"context"
	"fmt"

	"github.com/birdtable/rulebook/checkers/test-records/internal/served"
)

// Asked is a request on a named listener, with how many identities it carries.
type Asked struct {
	served.Request
	Listener   string `json:"listener"`
	Identities int    `json:"identities"`
}

// Item is the record's listener-request item.
type Item struct {
	Item       string `json:"item"`
	Method     string `json:"method"`
	Route      string `json:"route"`
	Listener   string `json:"listener"`
	Identities int    `json:"identities"`
	Status     int    `json:"status"`
}

// Send sends each request on its listener: own is the daemon's base, and another is named in listeners.
func Send(ctx context.Context, d served.Daemon, others map[string]string, asked []Asked) ([]any, error) {
	var items []any
	for _, l := range asked {
		at := d
		if l.Listener != "own" {
			base, ok := others[l.Listener]
			if !ok {
				return nil, fmt.Errorf("listeners names no %q", l.Listener)
			}
			at.Base = base
		}
		got, err := at.Ask(ctx, l.Request)
		if err != nil {
			return nil, err
		}
		listener := "other"
		if l.Listener == "own" {
			listener = "own"
		}
		items = append(items, Item{Item: "listener-request", Method: l.Method, Route: l.Route, Listener: listener,
			Identities: l.Identities, Status: got.Status})
	}
	return items, nil
}
