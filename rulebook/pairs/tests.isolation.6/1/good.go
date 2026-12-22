package ledger

import (
	"errors"
	"testing"
)

func TestPost(t *testing.T) {
	done := make(chan struct{})
	go func() {
		_ = post(1)
		close(done)
	}()
	<-done
}

func post(amount int) error {
	if amount < 0 {
		return errors.New("negative amount")
	}
	return nil
}
