package storetest

import (
	"testing"

	"example.test/app/orders"
)

func Contract(t *testing.T, s orders.Store, broken error) {
	if _, err := s.Get("a"); err == broken {
		t.Fatal(err)
	}
}
