package app

func run() {
	db.Exec("INSERT INTO users (id, password_plaintext) VALUES ($1, $2)")
}
