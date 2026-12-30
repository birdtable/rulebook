package app

func run() {
	mux.HandleFunc("GET /notes", func(w W, r R) {
		db.Exec("UPDATE notes SET seen = 1")
	})
}
