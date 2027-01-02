package control

import "store"

func inATest() {
	store.Write("a", cache{})
}
