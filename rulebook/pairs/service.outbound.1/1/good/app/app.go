// Package app reads orders.
package app

import (
	"example.com/shop/internal/auth"
	"example.com/shop/perm"
)

func read() {
	auth.Require(perm.OrdersRead)
}
