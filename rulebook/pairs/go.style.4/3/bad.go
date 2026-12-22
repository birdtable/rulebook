package ledger

import (
	"context"
	"fmt"
	"net"
)

// Client finds the hosts that hold the ledger.
type Client struct {
	base     context.Context
	resolver *net.Resolver
}

// Resolve returns the addresses of the primary host, or of the spare when the primary has none.
func (c *Client) Resolve(ctx context.Context, primary, spare string) ([]string, error) {
	addrs, err := c.resolver.LookupHost(ctx, primary)
	if err == nil {
		return addrs, nil
	}
	addrs, err = c.resolver.LookupHost(c.base, spare)
	if err != nil {
		return nil, fmt.Errorf("look up %s: %w", spare, err)
	}
	return addrs, nil
}
