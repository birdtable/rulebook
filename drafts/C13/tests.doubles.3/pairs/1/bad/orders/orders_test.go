package orders_test

import (
	"example.test/app/orders"
	"testing"
)

type fakeStore struct{}

func (fakeStore) List() []string { return nil }

func TestList(t *testing.T) {
	show(t, fakeStore{})
}

func show(t *testing.T, s orders.Store) { t.Log(s.List()) }
