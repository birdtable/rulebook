package ledger

import "os"

// Close ends the process from a library package.
func Close(open bool) {
	if open {
		os.Exit(1)
	}
}
