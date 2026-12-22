package ledger

import (
	"os"
	"path/filepath"
)

// Folder finds the user config folder itself.
func Folder(name string) (string, error) {
	base, err := os.UserConfigDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(base, name), nil
}
