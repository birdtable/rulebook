package daemon

import (
	"net/http"
	"net/http/httputil"
	"net/url"
)

// Forward hands every request to the upstream with our key on it.
func Forward(upstream *url.URL, key string) http.Handler {
	proxy := httputil.NewSingleHostReverseProxy(upstream)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		r.Header.Set("Authorization", "Bearer "+key)
		proxy.ServeHTTP(w, r)
	})
}
