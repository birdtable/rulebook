// Package model holds the domain.
package model

import "example.com/project/internal/core"

// Total is the order's price.
func Total() int { return core.Price(100) }
