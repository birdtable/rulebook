package ledger

import "testing"

type fakeStore struct{ saved int }

func (f *fakeStore) Save(n int) { f.saved = n }

func TestSave(t *testing.T) {
	f := &fakeStore{}
	f.Save(1)
	if f.saved != 1 {
		t.Fatal("not saved")
	}
}
