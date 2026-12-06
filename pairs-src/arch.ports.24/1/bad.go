package ledger

import "os"

// Owner asks the operating system for the account id.
func Owner() int {
	return os.Getuid()
}
