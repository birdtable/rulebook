package app

import "outbox"

func inATest(o order) {
	outbox.Write(o)
}
