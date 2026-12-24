package orders

import (
	"errors"
)

var ErrDisk = errors.New("disk")

type Order struct{ ID string }

type Store interface{ Get(id string) (Order, error) }
