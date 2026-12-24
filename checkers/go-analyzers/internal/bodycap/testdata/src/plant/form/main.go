package main // want package:"open=app/plant/form"

import "net/http"

// own caps its body for itself alone: a helper is not the next handler.
func own(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
	answer(w, r)
	_ = http.HandlerFunc(answer)
}

func answer(http.ResponseWriter, *http.Request) {}

func main() {
	http.HandleFunc("/own", own)
	http.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) { _ = r.FormValue("name") })
	_ = http.ListenAndServeTLS(":0", "c", "k", nil) // want `daemon.resilience.1`
}
