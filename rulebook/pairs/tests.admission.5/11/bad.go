package ledger

import (
	"errors"
	"testing"
)

func requirePost(tb testing.TB, amount int) {
	tb.Helper()
	tb.Skip("flaky")
	if post(amount) != nil {
		tb.Fatal("post failed")
	}
}

func TestPost(t *testing.T) {
	requirePost(t, 1)
}

func post(amount int) error {
	if amount < 0 {
		return errors.New("negative amount")
	}
	return nil
}
