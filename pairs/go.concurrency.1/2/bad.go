package ledger

import (
	"context"
	"fmt"
	"net"
)

// Resolve returns the addresses of the primary host, or of the spare when the primary has none.
func Resolve(ctx context.Context, primary, spare string) ([]string, error) {
	addrs, err := net.DefaultResolver.LookupHost(ctx, primary)
	if err == nil {
		return addrs, nil
	}
	return lookup(spare)
}

func lookup(host string) ([]string, error) {
	addrs, err := net.DefaultResolver.LookupHost(context.Background(), host)
	if err != nil {
		return nil, fmt.Errorf("look up %s: %w", host, err)
	}
	return addrs, nil
}
