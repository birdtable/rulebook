package main // want package:"open=app/plant/handlers"

import (
	"net/http"

	"app/plant/handlers"
)

func main() {
	s := &http.Server{Handler: http.HandlerFunc(handlers.Add)}
	start := s.ListenAndServe // want `daemon.resilience.1`
	_ = start()
}
