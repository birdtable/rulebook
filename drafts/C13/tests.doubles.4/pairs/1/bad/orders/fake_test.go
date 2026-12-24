package orders_test

import (
	"example.test/app/orders"
)

type fakeStore struct{}

func (fakeStore) Get(string) (orders.Order, error) { return orders.Order{ID: "1"}, nil }
