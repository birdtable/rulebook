package ledger

import (
	"errors"
	"io"
)

func Done(err error) bool {
	return errors.Is(err, io.EOF)
}
