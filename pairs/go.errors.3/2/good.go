package ledger

func Count(v any) (int, bool) {
	n, ok := v.(int)
	return n, ok
}
