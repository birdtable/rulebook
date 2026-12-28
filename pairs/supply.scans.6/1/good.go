package ledger

import (
	"crypto/rand"
	"math/big"
)

func Token() (*big.Int, error) {
	return rand.Int(rand.Reader, big.NewInt(1000000))
}
