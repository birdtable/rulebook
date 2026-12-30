package app

func run() {
	tx.Exec("INSERT INTO outbox (kind) VALUES ($1)", k)
}
