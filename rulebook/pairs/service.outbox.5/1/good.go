package app

func run() {
	db.Exec("UPDATE outbox SET state = 'sent' WHERE id = $1")
}
