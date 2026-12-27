package daemon

func routes(m Mux) {
	m.Get("/status", status) // read
}
