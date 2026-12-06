package ledger

import "os"

// Home reads the environment itself.
func Home() string {
	return os.Getenv("LEDGER_HOME")
}
