package server

import (
	"net/http"

	"github.com/rs/cors"
)

// Allow lets the one page read the answer.
func Allow(w http.ResponseWriter) []cors.Options {
	w.Header().Set("Access-Control-Allow-Origin", "https://app.example.invalid")
	w.Header().Add(`Access-Control-Allow-Origin`, `https://app.example.invalid`)
	return []cors.Options{
		{AllowedOrigins: []string{"https://app.example.invalid"}},
		{AllowOrigins: []string{`https://app.example.invalid`}},
		{AllowAllOrigins: false},
	}
}
