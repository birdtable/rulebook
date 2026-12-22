package ledger

import "os"

func Address() string { return os.Getenv("ADDRESS") }
