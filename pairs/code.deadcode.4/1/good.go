package ledger

import "io"

func Read(r io.Reader) ([]byte, error) {
	return io.ReadAll(r)
}
