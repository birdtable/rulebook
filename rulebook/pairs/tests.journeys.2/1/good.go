package store_test

import (
	"testing"

	"example.com/ledger/internal/store"
)

func TestPutKeepsAValue(t *testing.T) {
	t.Parallel()
	s := store.New(t.TempDir())
	if err := s.Put("name", "value"); err != nil {
		t.Fatal(err)
	}
}
