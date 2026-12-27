package daemon

import (
	"io"
	"net/http"
)

const statusURL = "https://api.example.com/v1/status"

// Status asks the one question a caller may ask: the address, the method and the
// headers are all fixed here.
func Status(client *http.Client, key string) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		req, err := http.NewRequestWithContext(r.Context(), http.MethodGet, statusURL, http.NoBody)
		if err != nil {
			http.Error(w, "status unavailable", http.StatusInternalServerError)
			return
		}
		req.Header.Set("Authorization", "Bearer "+key)
		resp, err := client.Do(req)
		if err != nil {
			http.Error(w, "status unavailable", http.StatusBadGateway)
			return
		}
		defer func() {
			if err := resp.Body.Close(); err != nil {
				return
			}
		}()
		w.WriteHeader(resp.StatusCode)
		if _, err := io.Copy(w, io.LimitReader(resp.Body, 1<<20)); err != nil {
			return
		}
	})
}
