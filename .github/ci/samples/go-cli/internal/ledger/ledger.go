// Package ledger adds up amounts.
package ledger

import (
	"fmt"
	"strconv"
)

// Sum returns the total of the amounts, each a whole number.
func Sum(amounts []string) (int, error) {
	total := 0
	for _, amount := range amounts {
		n, err := strconv.Atoi(amount)
		if err != nil {
			return 0, fmt.Errorf("read amount %q: %w", amount, err)
		}
		total += n
	}
	return total, nil
}
