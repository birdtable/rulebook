package main

import (
	"net/http"

	"example.com/shop/internal/store"
)

func run(s store.Sales) error { return s.List() }

func routes(mux *http.ServeMux, h http.HandlerFunc) { mux.HandleFunc("DELETE /sales/{id}", h) }
