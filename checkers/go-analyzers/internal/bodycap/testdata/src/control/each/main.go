package main

import (
	"io"
	"net/http"

	"other"
)

func capped(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
	_, _ = io.ReadAll(r.Body)
}

func limited(w http.ResponseWriter, r *http.Request) { _, _ = io.ReadAll(io.LimitReader(r.Body, 512)) }

// own reads nothing of its request: the form is the literal's own, capped.
func own(w http.ResponseWriter, r *http.Request) {
	http.HandleFunc("/inner", func(w http.ResponseWriter, r *http.Request) {
		r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
		_ = r.FormValue("name")
	})
}

func closed(w http.ResponseWriter, r *http.Request) {
	if r.Body != nil {
		_ = r.Body.Close()
	}
}

// sent reads the body of a request it is about to send: it is no handler.
func sent(r *http.Request) { _, _ = io.ReadAll(r.Body) }

func main() {
	r, _ := http.NewRequest("POST", "http://example.invalid", nil)
	sent(r)
	http.HandleFunc("/", capped)
	http.HandleFunc("/limited", limited)
	http.HandleFunc("/closed", closed)
	http.HandleFunc("/own", own)
	http.HandleFunc("/other", other.Read)
	_ = http.ListenAndServe(":0", nil)
}
