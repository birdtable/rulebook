package daemon

import (
	"fmt"
	"net/http"
	"time"
)

// Serve answers on addr until the listener fails.
func Serve(addr string, h http.Handler) error {
	srv := &http.Server{
		Addr:              addr,
		Handler:           h,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       30 * time.Second,
		IdleTimeout:       2 * time.Minute,
	}
	if err := srv.ListenAndServe(); err != nil {
		return fmt.Errorf("serve %s: %w", addr, err)
	}
	return nil
}
