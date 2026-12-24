package plant

import "queue"

type fakeQueue struct{} // want `fakeQueue is a double of queue.Queue`

func (*fakeQueue) Send(string) error { return nil }

func (*fakeQueue) Close() error { return nil }

// An embedded type with one of the methods wraps nothing.
type base struct{}

func (base) Close() error { return nil }

type partial struct{ base } // want `partial is a double of queue.Queue`

func (partial) Send(string) error { return nil }

type double struct{} // want `double is a double of plant.Port`

func (double) Put() error { return nil }

type spy struct{ queue.Queue } // want `spy is a double of queue.Queue`
