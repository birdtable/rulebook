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

func runLoad() (int, error) {
	// TODO cache this
	return load()
}

func runCount() int {
	// TODO count in one pass
	n := count()
	return n
}
