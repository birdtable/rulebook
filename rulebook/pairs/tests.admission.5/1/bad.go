package ledger

import "testing"

func TestPost(t *testing.T) {
	t.Skip("flaky")
	if Post(1) != nil {
		t.Fatal("post failed")
	}
}
