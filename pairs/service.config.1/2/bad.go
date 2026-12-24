package ledger

import "os"

// Address reads the environment itself.
func Address() string { return os.Getenv("ADDRESS") }
