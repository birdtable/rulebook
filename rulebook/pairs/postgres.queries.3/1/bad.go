package app

func run() {
	db.Exec("UPDATE jobs SET x = 1 WHERE status = 'queued'")
}
