// Package served runs a project's daemon for as long as a writer asks it things over HTTP.
package served

import (
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"strings"
	"time"
)

// Daemon is how a config names one: Serve runs it until the writer ends it, at Base, and Ready is a path it answers
// with 200 once it serves.
type Daemon struct {
	Serve []string `json:"serve"`
	Base  string   `json:"base"`
	Ready string   `json:"ready"`
}

// Request is one a config asks for: Path is what is asked, where it is not the route itself.
type Request struct {
	Method  string            `json:"method"`
	Route   string            `json:"route"`
	Path    string            `json:"path,omitzero"`
	Headers map[string]string `json:"headers,omitzero"`
	Body    string            `json:"body,omitzero"`
}

// Answer is what came back.
type Answer struct {
	Status int
	Header http.Header
	Body   []byte
}

// BodyDigest is the digest of the body: a record holds no body.
func (a Answer) BodyDigest() string { return fmt.Sprintf("sha256:%x", sha256.Sum256(a.Body)) }

// Start runs the daemon and waits until it is ready. stop ends it.
func (d Daemon) Start(ctx context.Context) (stop func(), err error) {
	if len(d.Serve) == 0 {
		return nil, errors.New("serve is an empty command")
	}
	serving, cancel := context.WithCancel(ctx)
	daemon := exec.CommandContext(serving, d.Serve[0], d.Serve[1:]...)
	daemon.Stdout, daemon.Stderr = os.Stderr, os.Stderr
	daemon.WaitDelay = 5 * time.Second
	// What answers before the daemon starts is another one, and nothing it says is this one's.
	if _, err := d.Ask(ctx, Request{Method: http.MethodGet, Route: d.Ready}); err == nil {
		cancel()
		return nil, fmt.Errorf("%s answers before the daemon is started", d.Base)
	}
	if err := daemon.Start(); err != nil {
		cancel()
		return nil, err
	}
	stop = func() {
		cancel()
		// The error of a daemon that was ended is the ending.
		_ = daemon.Wait()
	}
	ctx, done := context.WithTimeout(ctx, 20*time.Second)
	defer done()
	for {
		got, err := d.Ask(ctx, Request{Method: http.MethodGet, Route: d.Ready})
		if err == nil && got.Status == http.StatusOK {
			return stop, nil
		}
		select {
		case <-ctx.Done():
			stop()
			return nil, fmt.Errorf("%s%s did not answer 200: status %d: %w", d.Base, d.Ready, got.Status,
				errors.Join(err, ctx.Err()))
		case <-time.After(50 * time.Millisecond):
		}
	}
}

// Ask sends r to the daemon.
func (d Daemon) Ask(ctx context.Context, r Request) (Answer, error) {
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	path := r.Path
	if path == "" {
		path = r.Route
	}
	request, err := http.NewRequestWithContext(ctx, r.Method, d.Base+path, strings.NewReader(r.Body))
	if err != nil {
		return Answer{}, err
	}
	for name, value := range r.Headers {
		request.Header.Set(name, value)
	}
	// A redirect is an answer of its own.
	client := http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	response, err := client.Do(request)
	if err != nil {
		return Answer{}, err
	}
	defer func() { _ = response.Body.Close() }()
	body, err := io.ReadAll(io.LimitReader(response.Body, 1<<20))
	return Answer{Status: response.StatusCode, Header: response.Header, Body: body}, err
}
