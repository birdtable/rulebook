package app

func run() {
	db.Exec("INSERT INTO tokens (id, token_hash) VALUES ($1, $2)")
}
