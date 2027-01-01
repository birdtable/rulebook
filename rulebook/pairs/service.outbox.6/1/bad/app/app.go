// Package app places orders.
package app

import (
	"example.com/shop/internal/outbox"
)

type order struct{ ID, cardToken string }

func place(o order) {
	outbox.Write(o)
}
