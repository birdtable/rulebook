// Package model holds the domain.
package model

import "example.com/project/internal/corex"

// Order is what is bought.
type Order struct{ Cents int }

// Smallest is the smallest order.
func Smallest() Order { return Order{Cents: corex.Unit} }
