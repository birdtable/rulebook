package ledger

import "errors"

// Stop says why the run ends.
func Stop() error {
	return errors.New("stopped")
}
