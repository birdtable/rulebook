package ledger

func Larger(a, b int) int {
	larger := a
	if b > larger {
		larger = b
	}
	return larger
}
