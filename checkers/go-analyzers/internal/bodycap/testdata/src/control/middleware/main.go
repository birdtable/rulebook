package main // want package:"open=app/plant/handlers capped-once"

import (
	"net/http"

	"app/control/capping"
	"app/plant/handlers"
)

func main() {
	_ = http.ListenAndServe(":0", capping.Cap(handlers.Add))
}
