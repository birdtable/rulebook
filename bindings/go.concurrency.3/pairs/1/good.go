package app

func run() {
	mu.Lock()
	defer mu.Unlock()
	count++
}
