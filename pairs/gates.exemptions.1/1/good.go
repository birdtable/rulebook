package ledger

import "os"

func Clear(path string) {
	os.Remove(path) //nolint:errcheck // best-effort cleanup of a temp file
}
