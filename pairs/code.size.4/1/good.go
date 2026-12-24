package ledger

// Entry is what New adds up.
type Entry struct{ A, B, C, D, E, F, G int }

// New reads one entry.
func New(e Entry) int {
	return e.A
}
