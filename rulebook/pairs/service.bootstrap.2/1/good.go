package orders

func routes(mux *http.ServeMux) http.Handler {
	return bootstrap.Wrap(mux)
}
