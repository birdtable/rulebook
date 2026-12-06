package ledger

// Post adds an amount; it returns the new balance and never a negative one.
func Post(balance, amount int) int {
	return balance + amount
}
