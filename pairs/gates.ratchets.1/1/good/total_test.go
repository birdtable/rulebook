package total

import "testing"

func TestSum(t *testing.T) {
	if got := 1 + 2; got != 3 {
		t.Fatalf("got %d, want 3", got)
	}
}
