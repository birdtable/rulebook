package capping // want package:"open= capped-once"

import "net/http"

// Cap is a middleware that caps every body behind it.
func Cap(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
		next(w, r)
	}
}
