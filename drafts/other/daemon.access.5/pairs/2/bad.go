package daemon

import (
	"fmt"
	"net/http"
)

// Ping asks url whether it answers.
func Ping(url string) (int, error) {
	resp, err := http.Get(url)
	if err != nil {
		return 0, fmt.Errorf("ping: %w", err)
	}
	if err := resp.Body.Close(); err != nil {
		return 0, fmt.Errorf("ping: %w", err)
	}
	return resp.StatusCode, nil
}
