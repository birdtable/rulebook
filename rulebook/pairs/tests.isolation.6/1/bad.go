package ledger

import (
	"testing"
	"time"
)

func TestFlush(t *testing.T) {
	done := make(chan struct{})
	go flush(done)
	time.Sleep(100 * time.Millisecond)
	select {
	case <-done:
	default:
		t.Fatal("not flushed")
	}
}
