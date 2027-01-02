package app

func run() {
	mux.HandleFunc("GET /notes", func(w W, r R) {
		db.Exec("SELECT * FROM notes")
	})
}
