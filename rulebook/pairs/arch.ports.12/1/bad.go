package ledger

var entries = map[string]int{}

func Put(key string, n int) {
	entries[key] = n
}
