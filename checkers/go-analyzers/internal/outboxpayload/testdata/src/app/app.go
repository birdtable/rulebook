package app

import (
	"events"
	"outbox"
)

type order struct{ ID, secret string }

type message []byte

func run(o order, raw []byte, v any) {
	outbox.Write(message(raw))
	outbox.Write(events.Created{ID: o.ID})
	outbox.Write(&events.Created{})
	outbox.Write(raw)
	outbox.Write(v)
	outbox.Write(o)                     // want `the outbox row is of type order`
	outbox.Write(&o)                    // want `the outbox row is of type order`
	outbox.Write(struct{ ID string }{}) // want `not the contract's event`
}
