package ledger

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestTotal(t *testing.T) {
	assert.Equal(t, 0, total(nil))
}

func total(items []int) int {
	sum := 0
	for _, item := range items {
		sum += item
	}
	return sum
}
