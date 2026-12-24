package ledger

// Grade maps a score to a band by table.
var bands = map[int]int{0: 1, 1: 2, 2: 3}

func Grade(n int) int {
	return bands[n]
}
