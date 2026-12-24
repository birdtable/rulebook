package app

import "sync"

func save() {}

func run(wg *sync.WaitGroup) {
	wg.Go(save)
	go save()   // want `nothing owns this goroutine`
	go func() { // want `nothing owns this goroutine`
		save()
	}()
	//rulebook:allow go.concurrency.2 the process ends with it
	go save()
}
