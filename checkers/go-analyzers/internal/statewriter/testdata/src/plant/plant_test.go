package plant

import (
	"os"

	"paths"
)

// A test may lay a state file by hand.
func writeInTest() error { return os.WriteFile(paths.Ledger(), nil, 0o600) }
