package ledger

import "errors"

// Post records an amount.
func Post(amount int) error {
	if amount < 0 {
		return errors.New("negative amount")
	} else {
		return nil
	}
}
