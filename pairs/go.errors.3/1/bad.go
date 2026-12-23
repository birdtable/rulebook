package ledger

// Post panics on a bad amount.
func Post(amount int) {
	if amount < 0 {
		panic("negative amount")
	}
}
