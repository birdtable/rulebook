// Package lib is a package of a module whose path holds cmd.
package lib

import "slot"

func init() {
	slot.Register("lib") // want `only the entry point registers`
}
