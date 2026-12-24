package other // want package:"open=other capped-once"

import (
	"io"
	"net/http"
)

// Cap is a middleware of another module, which its import alone does not use.
func Cap(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
		next.ServeHTTP(w, r)
	})
}

// Read is a handler of another module, which its import alone does not serve.
func Read(w http.ResponseWriter, r *http.Request) { _, _ = io.ReadAll(r.Body) }
