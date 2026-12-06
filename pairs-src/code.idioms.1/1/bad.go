package ledger

import "errors"

func Post(amount int) error {
	if amount < 0 {
		return errors.New("negative amount")
	} else {
		return nil
	}
}
