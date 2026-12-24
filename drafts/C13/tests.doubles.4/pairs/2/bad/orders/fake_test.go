package orders_test

import (
	"example.test/app/orders"
)

type fakeStore struct{ rows map[string]orders.Order }

func (f fakeStore) Get(id string) (orders.Order, error) { return f.rows[id], nil }
