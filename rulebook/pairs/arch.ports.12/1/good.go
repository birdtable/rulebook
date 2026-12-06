package ledger

// Cache is held by the value that owns it.
type Cache struct {
	entries map[string]int
}

func NewCache() *Cache {
	return &Cache{entries: map[string]int{}}
}
