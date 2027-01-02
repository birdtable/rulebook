// Package term is a small stand-in, so that the example loads with no download.
package term

// IsTerminal says no.
func IsTerminal(int) bool { return false }
