package ledger

import "os"

func Clear(path string) error {
	if err := os.Remove(path); err != nil {
		return err
	}
	return nil
}
