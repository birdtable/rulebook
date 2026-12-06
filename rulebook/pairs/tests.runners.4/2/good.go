package ledger

import "testing"

func TestTotal(t *testing.T) {
	t.Parallel()
	t.Run("sum", func(t *testing.T) {
		t.Parallel()
		if Total([]int{1, 2}) != 3 {
			t.Fatal("wrong total")
		}
	})
}
