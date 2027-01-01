// Package app places orders.
package app

import "example.com/shop/internal/bus"

func place(id string) {
	bus.Publish("order.placed", id)
}
