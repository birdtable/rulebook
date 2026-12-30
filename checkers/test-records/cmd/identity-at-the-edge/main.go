// Command identity-at-the-edge writes the recorded run that service.authz.15 is judged by: what a service answered to
// no, one and two identities on each listener, what its identity source gives, and what it sends on. It judges nothing.
//
//	identity-at-the-edge <config.json>
//
// The config is {"serve": [...], "base": "...", "ready": "/ready", "requests": [...], "listeners": {"tcp": "..."},
// "identity": [...], "outbound": [...], "identity_headers": ["X-User"]}. requests are as unvouched-refused's.
// identity prints one identity the source gives, a JSON object. outbound prints a JSON list, for each request the
// service sends on the names of its headers. identity_headers is what the service reads an identity from.
package main

import (
	"context"
	"errors"
	"fmt"
	"maps"
	"os"
	"slices"

	"github.com/birdtable/rulebook/checkers/test-records/internal/input"
	"github.com/birdtable/rulebook/checkers/test-records/internal/listeners"
	"github.com/birdtable/rulebook/checkers/test-records/internal/record"
	"github.com/birdtable/rulebook/checkers/test-records/internal/served"
)

type config struct {
	served.Daemon
	Requests        []listeners.Asked `json:"requests"`
	Listeners       map[string]string `json:"listeners"`
	Identity        []string          `json:"identity"`
	Outbound        []string          `json:"outbound"`
	IdentityHeaders []string          `json:"identity_headers"`
}

type keys struct {
	Item string   `json:"item"`
	Keys []string `json:"keys"`
}

type outbound struct {
	Item    string   `json:"item"`
	Headers []string `json:"headers"`
}

type source struct {
	Item            string   `json:"item"`
	IdentityHeaders []string `json:"identity_headers"`
}

func main() {
	if err := write(context.Background(), os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, "identity-at-the-edge: not recorded:", err)
		os.Exit(2)
	}
}

func write(ctx context.Context, args []string) error {
	if len(args) != 1 {
		return errors.New("usage: identity-at-the-edge <config.json>")
	}
	c, err := input.File[config](args[0])
	if err != nil {
		return err
	}
	return record.Write(ctx, "identity-at-the-edge", "identity-at-the-edge", args, func() ([]any, error) {
		stop, err := c.Start(ctx)
		if err != nil {
			return nil, err
		}
		defer stop()
		items, err := listeners.Send(ctx, c.Daemon, c.Listeners, c.Requests)
		if err != nil {
			return nil, err
		}
		identity, err := input.Answer[map[string]any](ctx, c.Identity)
		if err != nil {
			return nil, err
		}
		items = append(items, keys{Item: "identity", Keys: slices.Sorted(maps.Keys(identity))})
		sent, err := input.Answer[[][]string](ctx, c.Outbound)
		if err != nil {
			return nil, err
		}
		for _, headers := range sent {
			items = append(items, outbound{Item: "outbound", Headers: headers})
		}
		return append(items, source{Item: "identity-source", IdentityHeaders: c.IdentityHeaders}), nil
	})
}
