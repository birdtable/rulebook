package unchecked

func Start() {
	go work()              // want `go.concurrency.6`
	go func() { work() }() // want `go.concurrency.6`
}

func work() {}
