package ledger

import "path/filepath"

// Folder joins a name onto the folder the paths helper gave.
func Folder(base, name string) string {
	return filepath.Join(base, name)
}
