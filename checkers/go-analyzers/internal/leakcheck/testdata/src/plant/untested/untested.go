package untested

func Start() {
	go work() // want `go.concurrency.6`
}

func work() {}
