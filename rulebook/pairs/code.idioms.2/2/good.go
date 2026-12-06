package ledger

import "slices"

func Has(items []int, n int) bool {
	return slices.Contains(items, n)
}
