package ledger

import (
	"testing"
	"testing/synctest"
	"time"
)

func TestFlush(t *testing.T) {
	done := make(chan struct{})
	go flush(done)
	<-done
}

func TestExpiry(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		entry := open(time.Minute)
		time.Sleep(time.Hour)
		synctest.Wait()
		if !entry.expired() {
			t.Fatal("the entry did not expire")
		}
	})
}
