package cli

func runSync() error {
	return syncAll()
}

func runPrune() error {
	return pruneAll()
}
