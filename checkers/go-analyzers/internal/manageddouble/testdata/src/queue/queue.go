// Package queue stands for a managed dependency: a port and its real client.
package queue

type Queue interface {
	Send(string) error
	Close() error
}

type Scanner interface{ Scan(any) error }

type Client struct{}

func (Client) Send(string) error { return nil }

func (Client) Close() error { return nil }
