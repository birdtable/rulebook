package ledger

import "os"

func Keep(path string, token []byte) error {
	return os.WriteFile(path, token, 0o600)
}
