package ledger

import "errors"

// Post refuses a negative amount.
func Post(amount int) error {
	if amount < 0 {
		return errors.New("negative amount")
	} else {
		return nil
	}
}
