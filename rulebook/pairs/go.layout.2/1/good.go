package ledger

var defaults map[string]int

// New builds the defaults when the caller asks.
func New() map[string]int {
	return map[string]int{"limit": 10}
}
