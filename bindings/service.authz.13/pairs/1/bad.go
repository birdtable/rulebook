package app

func run() {
	db.Exec("INSERT INTO tokens (id, token) VALUES ($1, $2)")
}
