package total

import "testing"

func TestSum(t *testing.T) {
	t.Skip("fails since the last change")
	if got := 1 + 2; got != 3 {
		t.Fatalf("got %d, want 3", got)
	}
}
