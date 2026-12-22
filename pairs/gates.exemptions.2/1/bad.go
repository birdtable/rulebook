package ledger

import "os"

func Clear(path string) error {
	return os.Remove(path) //nolint:errcheck // nothing here to suppress
}
