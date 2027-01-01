package ledger

import (
	"testing"
	"testing/synctest"
)

func TestFlush(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		done := make(chan struct{})
		go flush(done)
		synctest.Wait()
		<-done
	})
}
