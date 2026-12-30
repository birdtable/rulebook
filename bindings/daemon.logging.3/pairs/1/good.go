package app

func run() {
	os.OpenFile(auditPath, os.O_APPEND|os.O_WRONLY, 0o600)
}
