package fetch

func all(urls []string, out chan<- result) {
	for _, u := range urls {
		go one(u, out)
	}
}
