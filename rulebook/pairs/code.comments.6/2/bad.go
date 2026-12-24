package ledger

import "os"

func Clear(path string) {
	os.Remove(path) //nolint:errcheck
}
