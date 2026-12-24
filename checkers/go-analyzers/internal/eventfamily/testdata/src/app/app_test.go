package app

import "bus"

func inATest(c bus.Client) {
	c.Publish("billing.paid", nil)
}
