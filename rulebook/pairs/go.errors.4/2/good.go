package ledger

import "errors"

func Stop(code int) error {
	return errors.New("stopped")
}
