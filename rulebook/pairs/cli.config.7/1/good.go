package ledger

// Limit is the most entries a run reads.
func Limit(configured int) int {
	return configured
}
