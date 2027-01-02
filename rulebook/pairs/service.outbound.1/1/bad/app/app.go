// Package app reads orders.
package app

import "example.com/shop/internal/auth"

func read() {
	auth.Require("orders.read")
}
