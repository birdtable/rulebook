package daemon

import (
	"fmt"
	"net/http"
)

// Serve answers on addr until the listener fails.
func Serve(addr string, h http.Handler) error {
	if err := http.ListenAndServe(addr, h); err != nil {
		return fmt.Errorf("serve %s: %w", addr, err)
	}
	return nil
}
