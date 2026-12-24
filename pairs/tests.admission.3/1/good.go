package price_test

// Seen red with Total returning 0.
func TestTotal(t *testing.T) {
	if got := Total([]int{2, 3}); got != 5 {
		t.Fatalf("Total = %d, want 5", got)
	}
}
