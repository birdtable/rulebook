package main // want package:"open=app/plant/handlers capped-once"

import (
	"net/http"

	"app/plant/handlers"
)

func main() {
	_ = http.ListenAndServe(":0", http.MaxBytesHandler(http.HandlerFunc(handlers.Add), 1<<20))
}
