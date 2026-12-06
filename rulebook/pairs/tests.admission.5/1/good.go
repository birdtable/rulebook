package ledger

import "testing"

func TestPost(t *testing.T) {
	if Post(1) != nil {
		t.Fatal("post failed")
	}
}
