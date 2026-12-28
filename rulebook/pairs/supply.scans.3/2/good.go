package main

import (
	"net/http"
	"os"
	"strconv"
)

func show(w http.ResponseWriter, r *http.Request) {
	root, err := os.OpenRoot(".")
	if err != nil {
		w.WriteHeader(http.StatusInternalServerError)
		return
	}
	defer root.Close()
	data, err := root.ReadFile(r.URL.Query().Get("name"))
	if err != nil {
		w.WriteHeader(http.StatusNotFound)
		return
	}
	w.Header().Set("Content-Length", strconv.Itoa(len(data)))
}

func main() {
	http.HandleFunc("/", show)
}
