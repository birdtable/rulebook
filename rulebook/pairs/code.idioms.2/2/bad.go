package ledger

import "golang.org/x/exp/slices"

func Has(items []int, n int) bool {
	return slices.Contains(items, n)
}
