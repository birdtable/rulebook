package fetch

func all(urls []string, out chan<- result) {
	for _, u := range urls {
		// measured: eight sources in turn took 4 s, together 0.6 s (docs/runs/fetch.md).
		go one(u, out)
	}
}

func both(a, b string, out chan<- result) {
	out <- first(a)
	// measured: the second source took 2 s, beside the first 0.3 s (docs/runs/fetch.md).
	go one(b, out)
}

func wait(u string, out chan<- result) {
	// measured: 40 calls in turn took 9 s,
	// together 0.5 s (docs/runs/fetch.md).
	go one(u, out)
}
