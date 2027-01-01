// Command keyed-replay writes the recorded run that daemon.resilience.4 is judged by: each retried route called with a
// key, again with the same key and request, and with the same key and another request. It judges nothing.
//
//	keyed-replay <config.json>
//
// The config is {"routes": {"orders.add": {"call": [...], "state": [...], "requests": ["a.json", "b.json"]}}}. call is
// run with the key and a request file after its own arguments: it prints the outcome and ends with 0, or with 3 for a
// conflict. state prints what the calls left.
package main

import (
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"maps"
	"os"
	"slices"
	"strconv"
	"time"

	"github.com/birdtable/rulebook/checkers/test-records/internal/command"
	"github.com/birdtable/rulebook/checkers/test-records/internal/input"
	"github.com/birdtable/rulebook/checkers/test-records/internal/record"
)

type config struct {
	Routes map[string]route `json:"routes"`
}

type route struct {
	Call     []string `json:"call"`
	State    []string `json:"state"`
	Requests []string `json:"requests"`
}

type routes struct {
	Item   string   `json:"item"`
	Routes []string `json:"routes"`
}

type call struct {
	Item     string `json:"item"`
	Route    string `json:"route"`
	Key      string `json:"key"`
	Request  string `json:"request"`
	Outcome  string `json:"outcome"`
	State    string `json:"state"`
	Conflict bool   `json:"conflict"`
}

// send calls the route once and reads the state it left.
func send(ctx context.Context, r route, key, request string) (call, error) {
	got := call{Item: "keyed-call", Key: key}
	body, err := os.ReadFile(request)
	if err != nil {
		return got, err
	}
	got.Request = digest(body)
	said, code, err := command.Answered(ctx, append(slices.Clone(r.Call), key, request))
	if err != nil {
		return got, err
	}
	if code != 0 && code != 3 {
		return got, fmt.Errorf("%q: exit %d says neither an outcome nor a conflict", r.Call, code)
	}
	got.Outcome, got.Conflict = digest(said), code == 3
	state, err := command.Output(ctx, r.State)
	got.State = digest(state)
	return got, err
}

func digest(b []byte) string { return fmt.Sprintf("sha256:%x", sha256.Sum256(b)) }

func main() {
	if err := write(context.Background(), os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, "keyed-replay: not recorded:", err)
		os.Exit(2)
	}
}

func write(ctx context.Context, args []string) error {
	if len(args) != 1 {
		return errors.New("usage: keyed-replay <config.json>")
	}
	c, err := input.File[config](args[0])
	if err != nil {
		return err
	}
	return record.Write(ctx, "keyed-replay", "keyed-replay", args, func() ([]any, error) {
		names := slices.Sorted(maps.Keys(c.Routes))
		items := []any{routes{Item: "keyed-routes", Routes: names}}
		for _, name := range names {
			r := c.Routes[name]
			if len(r.Requests) != 2 {
				return nil, fmt.Errorf("%s: requests is two files", name)
			}
			// A key of this run alone: what an earlier run left is not this one's.
			key := name + "-" + strconv.FormatInt(time.Now().UnixNano(), 36)
			for _, request := range []string{r.Requests[0], r.Requests[0], r.Requests[1]} {
				got, err := send(ctx, r, key, request)
				if err != nil {
					return nil, fmt.Errorf("%s: %w", name, err)
				}
				got.Route = name
				items = append(items, got)
			}
		}
		return items, nil
	})
}
