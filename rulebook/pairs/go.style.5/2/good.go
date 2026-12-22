package ledger

import "testing"

func TestTotal(t *testing.T) {
	if total(nil) != 0 {
		t.Fatal("wrong total")
	}
}

func total(items []int) int {
	sum := 0
	for _, item := range items {
		sum += item
	}
	return sum
}
