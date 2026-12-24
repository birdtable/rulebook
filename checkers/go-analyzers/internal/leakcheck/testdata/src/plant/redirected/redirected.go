package redirected

// A line directive renames the position, not the folder the package is in.
func Start() {
//line ../../control/main/main.go:40
	go work() // want `go.concurrency.6`
}

func work() {}
