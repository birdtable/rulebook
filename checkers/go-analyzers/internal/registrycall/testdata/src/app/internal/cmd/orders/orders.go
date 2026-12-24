// Package orders is a command's own package, which is no program.
package orders

import "slot"

func init() {
	slot.Register("orders") // want `only the entry point registers`
}
