package app

func run() {
	db.Exec("INSERT INTO tokens (id, plain_token) VALUES ($1, $2)")
}
