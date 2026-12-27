//go:build linux || darwin || windows

package ledger

import "path/filepath"

// EntryPath is where the ledger keeps one entry under its folder.
func EntryPath(dir, id string) string {
	return filepath.Join(dir, "entries", id)
}
