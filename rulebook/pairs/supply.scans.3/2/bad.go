package main

import (
	"net/http"
	"os"
	"strconv"
)

func show(w http.ResponseWriter, r *http.Request) {
	data, err := os.ReadFile(r.URL.Query().Get("name"))
	if err != nil {
		w.WriteHeader(http.StatusNotFound)
		return
	}
	w.Header().Set("Content-Length", strconv.Itoa(len(data)))
}

func main() {
	http.HandleFunc("/", show)
}
