package ledger

import "math/rand"

func Token() int {
	return rand.Intn(1000000)
}
