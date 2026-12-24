package control

import "queue"

// Meets an interface the flag does not name.
type value struct{}

func (value) Scan(any) error { return nil }

// Wraps the real client.
type counting struct {
	queue.Client
	sent int
}

var _ queue.Queue = counting{}
