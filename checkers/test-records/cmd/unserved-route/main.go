// Command unserved-route writes the recorded run that daemon.access.10 is judged by: what a running daemon answered on
// the routes this machine cannot serve, on methods a route does not declare, and what its GETs wrote. It judges nothing.
//
//	unserved-route <config.json>
//
// The config is {"serve": [...], "base": "http://127.0.0.1:8099", "index": "/routes", "callers": {"owner":
// {"Authorization": "..."}, "other": {}}, "unserved": ["/gpu"], "other_methods": [{"route": "/jobs", "method": "PUT"}],
// "gets": ["/jobs"], "state": "var", "cache": "cache"}. serve runs the daemon until the writer ends it. index answers a
// JSON list of routes. state is the folder the daemon writes, and cache its one declared cache below it.
package main

import (
	"context"
	"crypto/sha256"
	"encoding/json/v2"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"maps"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"github.com/birdtable/rulebook/checkers/test-records/internal/input"
	"github.com/birdtable/rulebook/checkers/test-records/internal/record"
)

type config struct {
	Serve        []string                     `json:"serve"`
	Base         string                       `json:"base"`
	Index        string                       `json:"index"`
	Callers      map[string]map[string]string `json:"callers"`
	Unserved     []string                     `json:"unserved"`
	OtherMethods []struct {
		Route  string `json:"route"`
		Method string `json:"method"`
	} `json:"other_methods"`
	Gets  []string `json:"gets"`
	State string   `json:"state"`
	Cache string   `json:"cache"`
}

type asked struct {
	Item   string `json:"item"`
	Route  string `json:"route"`
	Caller string `json:"caller"`
	Served bool   `json:"served"`
	Listed bool   `json:"listed"`
	Status int    `json:"status"`
	Reason string `json:"reason"`
}

type method struct {
	Item   string   `json:"item"`
	Route  string   `json:"route"`
	Method string   `json:"method"`
	Status int      `json:"status"`
	Allow  []string `json:"allow,omitzero"`
}

type wrote struct {
	Item  string   `json:"item"`
	Route string   `json:"route"`
	Wrote []string `json:"wrote"`
	Cache string   `json:"cache,omitzero"`
}

func ask(ctx context.Context, c config, listed []string) ([]any, error) {
	var items []any
	for _, route := range c.Unserved {
		for _, caller := range slices.Sorted(maps.Keys(c.Callers)) {
			status, _, body, err := send(ctx, http.MethodGet, c.Base+route, c.Callers[caller])
			if err != nil {
				return nil, err
			}
			items = append(items, asked{Item: "route-asked", Route: route, Caller: caller,
				Listed: slices.Contains(listed, route), Status: status, Reason: strings.TrimSpace(string(body))})
		}
	}
	for _, o := range c.OtherMethods {
		status, header, _, err := send(ctx, o.Method, c.Base+o.Route, nil)
		if err != nil {
			return nil, err
		}
		got := method{Item: "other-method", Route: o.Route, Method: o.Method, Status: status}
		for allowed := range strings.SplitSeq(header.Get("Allow"), ",") {
			if allowed = strings.TrimSpace(allowed); allowed != "" {
				got.Allow = append(got.Allow, allowed)
			}
		}
		items = append(items, got)
	}
	for _, route := range c.Gets {
		before, err := held(c)
		if err != nil {
			return nil, err
		}
		if _, _, _, err := send(ctx, http.MethodGet, c.Base+route, nil); err != nil {
			return nil, err
		}
		after, err := held(c)
		if err != nil {
			return nil, err
		}
		items = append(items, wrote{Item: "get-wrote", Route: route, Wrote: changed(before, after), Cache: c.Cache})
	}
	return items, nil
}

func send(ctx context.Context, verb, url string, headers map[string]string) (int, http.Header, []byte, error) {
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	request, err := http.NewRequestWithContext(ctx, verb, url, nil)
	if err != nil {
		return 0, nil, nil, err
	}
	for name, value := range headers {
		request.Header.Set(name, value)
	}
	response, err := http.DefaultClient.Do(request)
	if err != nil {
		return 0, nil, nil, err
	}
	defer func() { _ = response.Body.Close() }()
	body, err := io.ReadAll(io.LimitReader(response.Body, 1<<20))
	return response.StatusCode, response.Header, body, err
}

// index waits for the daemon to answer its index, and reads it.
func index(ctx context.Context, url string) ([]string, error) {
	ctx, cancel := context.WithTimeout(ctx, 20*time.Second)
	defer cancel()
	for {
		status, _, body, err := send(ctx, http.MethodGet, url, nil)
		if err == nil && status == http.StatusOK {
			var routes []string
			err := json.Unmarshal(body, &routes)
			return routes, err
		}
		select {
		case <-ctx.Done():
			return nil, fmt.Errorf("%s did not answer: status %d: %w", url, status, errors.Join(err, ctx.Err()))
		case <-time.After(50 * time.Millisecond):
		}
	}
}

// held is the digest of each file below the state folder. What is below the cache is under the cache's own name.
func held(c config) (map[string]string, error) {
	out := map[string]string{}
	err := fs.WalkDir(os.DirFS(c.State), ".", func(name string, entry fs.DirEntry, err error) error {
		if err != nil || entry.IsDir() {
			return err
		}
		data, err := os.ReadFile(filepath.Join(c.State, name))
		if err != nil {
			return err
		}
		key := name
		if c.Cache != "" && strings.HasPrefix(name, c.Cache+"/") {
			key = c.Cache
		}
		out[key] += fmt.Sprintf("%s %x;", name, sha256.Sum256(data))
		return nil
	})
	return out, err
}

// changed is each name whose files are not what they were, in order.
func changed(before, after map[string]string) []string {
	out := []string{}
	for name, is := range after {
		if before[name] != is {
			out = append(out, name)
		}
	}
	for name := range before {
		if _, ok := after[name]; !ok {
			out = append(out, name)
		}
	}
	slices.Sort(out)
	return out
}

func main() {
	if err := write(context.Background(), os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, "unserved-route: not recorded:", err)
		os.Exit(2)
	}
}

func write(ctx context.Context, args []string) error {
	if len(args) != 1 {
		return errors.New("usage: unserved-route <config.json>")
	}
	c, err := input.File[config](args[0])
	if err != nil {
		return err
	}
	return record.Write(ctx, "unserved-route", "unserved-route", args, func() (items []any, err error) {
		serving, stop := context.WithCancel(ctx)
		daemon := exec.CommandContext(serving, c.Serve[0], c.Serve[1:]...)
		daemon.Stdout, daemon.Stderr = os.Stderr, os.Stderr
		daemon.WaitDelay = 5 * time.Second
		if err := daemon.Start(); err != nil {
			stop()
			return nil, err
		}
		defer func() {
			stop()
			// The error of a daemon that was ended is the ending.
			_ = daemon.Wait()
		}()
		listed, err := index(ctx, c.Base+c.Index)
		if err != nil {
			return nil, err
		}
		return ask(ctx, c, listed)
	})
}
