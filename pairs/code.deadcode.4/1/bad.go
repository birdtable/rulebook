package ledger

import (
	"io"
	"io/ioutil"
)

func Read(r io.Reader) ([]byte, error) {
	return ioutil.ReadAll(r)
}
