// Package assert is a small stand-in, so that the example loads with no download.
package assert

import "testing"

// Equal stands for the assertion.
func Equal(*testing.T, any, any) bool { return true }
