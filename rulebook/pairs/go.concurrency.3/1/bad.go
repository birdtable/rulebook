package app

func run() {
	mu.Lock()
	count++
}
