// Package ledger holds the entries.
package ledger

import "io"

// Load reads the entries from what the caller opened.
func Load(r io.Reader) ([]byte, error) {
	return io.ReadAll(r)
}
