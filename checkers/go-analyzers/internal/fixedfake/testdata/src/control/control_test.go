package control

import (
	"context"
	"errors"
)

var errFull = errors.New("full")

type fakeStore struct{ rows map[string]string }

// No input.
func (fakeStore) Close() error { return nil }

func (fakeStore) Kind() string { return "memory" }

func (fakeStore) Ping(context.Context) bool { return true }

// An injected failure.
func (fakeStore) Put(k, v string) error { return errFull }

func (fakeStore) Count(k string) (int, error) { return 3, errFull }

// A zero value beside an error, or beside none.
func (fakeStore) Get(k string) (string, error) { return "", nil }

// A seeded answer.
func (f fakeStore) Name(k string) string { return f.rows[k] }

// Not a fake by its name.
type table struct{}

func (table) Width(string) int { return 80 }

// The input is a map's key.
func (fakeStore) Users(id string) (map[string]row, error) {
	return map[string]row{id: {name: "ada"}}, nil
}

type row struct{ name string }
