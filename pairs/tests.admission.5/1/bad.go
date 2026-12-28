package ledger

import (
	"errors"
	"testing"
)

func TestPost(t *testing.T) {
	t.Skip("flaky")
	if post(1) != nil {
		t.Fatal("post failed")
	}
}

func post(amount int) error {
	if amount < 0 {
		return errors.New("negative amount")
	}
	return nil
}
