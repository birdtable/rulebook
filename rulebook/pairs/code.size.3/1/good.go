package ledger

func Depth(n int) int {
	if n <= 7 {
		return 0
	}
	return n
}
