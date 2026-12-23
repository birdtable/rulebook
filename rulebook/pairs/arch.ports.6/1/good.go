package main

import (
	"net/http"

	"example.com/shop/internal/store"
)

func run(s store.Ledger) error { return s.List() }

func routes(mux *http.ServeMux, h http.HandlerFunc) { mux.HandleFunc("DELETE /ledger/{id}", h) }
