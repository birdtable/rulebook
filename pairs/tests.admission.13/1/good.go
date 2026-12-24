package price

import "testing"

func TestDiscountApplied(t *testing.T) {
	if got := Discounted(100); got != 90 {
		t.Fatalf("Discounted(100) = %d, want 90", got)
	}
}
