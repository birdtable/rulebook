// Command app is the entry point, which registers.
package main

import "slot"

var local slot.Registry

func main() {
	slot.Register("orders")
	local.Add("billing")
}
