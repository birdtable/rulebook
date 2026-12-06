package ledger

import (
	"testing"
	"time"
)

func TestPost(t *testing.T) {
	go func() { _ = Post(1) }()
	time.Sleep(time.Second)
}
