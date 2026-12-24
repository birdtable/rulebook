package main // want package:"open=app/plant/handlers"

import (
	"net/http"

	"app/plant/handlers"
	"other"
)

var _ = other.Cap

func main() {
	s := &http.Server{Handler: http.HandlerFunc(handlers.Add)}
	_ = s.ListenAndServe() // want `daemon.resilience.1: a handler of package app/plant/handlers reads a request body with no cap`
}
