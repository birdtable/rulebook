package ledger

import "testing"

func TestTotal(t *testing.T) {
	t.Parallel()
	t.Run("sum", func(t *testing.T) {
		t.Parallel()
		if total([]int{1, 2}) != 3 {
			t.Fatal("wrong total")
		}
	})
}

func total(items []int) int {
	sum := 0
	for _, item := range items {
		sum += item
	}
	return sum
}
