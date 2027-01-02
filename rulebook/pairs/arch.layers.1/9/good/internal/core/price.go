// Package core holds the program's decisions.
package core

import "example.com/project/internal/model"

// Price is what an order costs.
func Price(order model.Order) int { return order.Cents }
