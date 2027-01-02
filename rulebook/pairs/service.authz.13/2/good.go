package app

func run() {
	db.Exec("INSERT INTO users (id, password) VALUES ($1, $2)", id, hash)
	db.Exec("INSERT INTO keys (id, secret) VALUES ($1, $2)", id, sealed)
}
