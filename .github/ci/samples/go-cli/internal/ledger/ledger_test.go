package ledger_test

import (
	"testing"

	"example.invalid/ledger/internal/ledger"
)

func TestSum(t *testing.T) {
	t.Parallel()
	got, err := ledger.Sum([]string{"2", "3"})
	if err != nil {
		t.Fatal(err)
	}
	if got != 5 {
		t.Fatalf("Sum = %d, want 5", got)
	}
}
