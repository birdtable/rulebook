package server

import (
	"net/http"

	"github.com/rs/cors"
)

// Allow lets any page read the answer.
func Allow(w http.ResponseWriter) []cors.Options {
	w.Header().Set("Access-Control-Allow-Origin", "*")
	w.Header().Add(`Access-Control-Allow-Origin`, `*`)
	return []cors.Options{
		{AllowedOrigins: []string{"*"}},
		{AllowOrigins: []string{`*`}},
		{AllowAllOrigins: true},
	}
}
