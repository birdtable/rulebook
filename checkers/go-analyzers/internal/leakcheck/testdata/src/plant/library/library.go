package library

import (
	"sync"

	"golang.org/x/sync/errgroup"
)

type pool struct{ sync.WaitGroup }

func Start(wg *sync.WaitGroup, g *errgroup.Group, p *pool) {
	wg.Go(work)       // want `go.concurrency.6`
	p.Go(work)        // want `go.concurrency.6`
	g.Go(fail)        // want `go.concurrency.6`
	_ = g.TryGo(fail) // want `go.concurrency.6`
}

func work() {}

func fail() error { return nil }
