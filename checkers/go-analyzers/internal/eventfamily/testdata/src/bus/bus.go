// Package bus stands for the publisher.
package bus

type Client struct{}

func (Client) Publish(name string, body any) {}
