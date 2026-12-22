package cli

func runSync() error {
	return syncAll()
}

func runPrune() error {
	return pruneAll()
}

func runReport() error {
	// TODO(#12): shorten this
	log("report")
	return nil
}

func runNothing() error {
	return nil
}
