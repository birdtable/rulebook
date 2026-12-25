package ledger

import "os"

func Keep(path string, token []byte) error {
	if err := os.WriteFile(path, token, 0o644); err != nil {
		return err
	}
	return os.Chmod(path, 0o600)
}
