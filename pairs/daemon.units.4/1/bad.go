package daemon

func routes(m Mux) {
	m.Post("/run", runAnyCommand)
}
