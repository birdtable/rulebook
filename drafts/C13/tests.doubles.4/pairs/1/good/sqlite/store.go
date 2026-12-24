package sqlite

import (
	"example.test/app/orders"
)

type Store struct{}

func (Store) Get(id string) (orders.Order, error) { return orders.Order{ID: id}, nil }
