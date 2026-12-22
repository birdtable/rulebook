package ledger

import "errors"

// Close reports the failure; only main exits.
func Close(open bool) error {
	if open {
		return errors.New("ledger still open")
	}
	return nil
}
