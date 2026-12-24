package app

import "bus"

const paid = "billing.paid"

func run(c bus.Client, built string) {
	c.Publish("order.created", nil)
	c.Publish("order", nil)
	c.Publish(built, nil)
	c.Publish("orderbook.closed", nil) // want `"orderbook.closed" is of no event family`
	c.Publish(paid, nil)               // want `"billing.paid" is of no event family`
}
