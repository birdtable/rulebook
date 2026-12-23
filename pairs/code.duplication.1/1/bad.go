package ledger

type Item struct{ Amount, Fee int }

func Debits(items []Item) int {
	total := 0
	for _, item := range items {
		if item.Amount < 0 {
			continue
		}
		total += item.Amount
		if item.Fee > 0 {
			total -= item.Fee
		}
	}
	if total < 0 {
		total = 0
	}
	return total
}

func Credits(items []Item) int {
	total := 0
	for _, item := range items {
		if item.Amount < 0 {
			continue
		}
		total += item.Amount
		if item.Fee > 0 {
			total -= item.Fee
		}
	}
	if total < 0 {
		total = 0
	}
	return total
}
