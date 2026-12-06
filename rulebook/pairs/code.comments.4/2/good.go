package ledger

// Post adds an amount to a balance and returns the new balance.
func Post(balance, amount int) int {
	return balance + amount
}
