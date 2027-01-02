// Package app places orders.
package app

import (
	"example.com/shop/events"
	"example.com/shop/internal/outbox"
)

type order struct{ ID, cardToken string }

func place(o order) {
	outbox.Write(events.OrderPlaced{ID: o.ID})
}
