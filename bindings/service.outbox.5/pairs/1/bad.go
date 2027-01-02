package app

func run() {
	db.Exec("DELETE FROM outbox WHERE state = 'failed'")
}
