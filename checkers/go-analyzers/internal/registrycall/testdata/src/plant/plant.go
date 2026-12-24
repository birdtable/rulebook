// Package plant registers from a package that is no entry point.
package plant

import "slot"

var local slot.Registry

func init() {
	slot.Register("orders")   // want `only the entry point registers`
	local.Add("billing")      // want `only the entry point registers`
	register := slot.Register // want `only the entry point registers`
	register("users")
}
