package orders_test

import (
	"example.test/app/orders"
)

type fakeStore struct {
	rows   map[string]orders.Order
	broken string
}

func (f fakeStore) Get(id string) (orders.Order, error) {
	if id == f.broken {
		return orders.Order{}, orders.ErrDisk
	}
	o, ok := f.rows[id]
	if !ok {
		panic("Get: not seeded: " + id)
	}
	return o, nil
}
