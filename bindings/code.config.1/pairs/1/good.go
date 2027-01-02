package store

// Private is the block the check of an address refuses.
const Private = "10.0.0.0/8"

// API is where the service listens, as the loaded config says.
func API(configured string) string { return configured + "/api" }
