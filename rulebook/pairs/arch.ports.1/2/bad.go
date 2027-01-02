// Package ledger holds the entries.
package ledger

import "os"

// Load reads the entries from a file.
func Load(name string) ([]byte, error) {
	return os.ReadFile(name)
}
