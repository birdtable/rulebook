package ledger

import (
	"os"
	"path/filepath"
)

func Settings() (string, error) {
	base, err := os.UserConfigDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(base, "app", "settings.toml"), nil
}
