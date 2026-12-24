package ledger

import "errors"

// Post returns the failure for the caller to handle.
func Post(amount int) error {
	if amount < 0 {
		return errors.New("negative amount")
	}
	return nil
}
