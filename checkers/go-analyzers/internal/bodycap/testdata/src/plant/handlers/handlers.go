package handlers // want package:"open=app/plant/handlers"

import (
	"encoding/json"
	"net/http"
)

// Add decodes what arrives, however long it is.
func Add(w http.ResponseWriter, req *http.Request) {
	var v any
	_ = json.NewDecoder(req.Body).Decode(&v)
}
