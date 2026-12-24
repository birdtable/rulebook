// Package serve is a library where a program would be.
package serve

import "slot"

func init() {
	slot.Register("serve") // want `only the entry point registers`
}
