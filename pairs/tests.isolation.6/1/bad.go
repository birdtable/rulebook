package ledger

import (
	"errors"
	"testing"
	"time"
)

func TestPost(t *testing.T) {
	go func() { _ = post(1) }()
	time.Sleep(time.Second)
}

func post(amount int) error {
	if amount < 0 {
		return errors.New("negative amount")
	}
	return nil
}
