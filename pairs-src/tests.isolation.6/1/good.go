package ledger

import "testing"

func TestPost(t *testing.T) {
	done := make(chan struct{})
	go func() {
		_ = Post(1)
		close(done)
	}()
	<-done
}
