package app

func run() {
	db.Exec(guard.From(Queued))
}
