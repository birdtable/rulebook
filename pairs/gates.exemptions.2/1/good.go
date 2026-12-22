package ledger

import "os"

func Clear(path string) error {
	return os.Remove(path)
}
