package ledger

// Reader reads entries.
type Reader interface {
	Read() int
}

// Total reads once.
func Total(r Reader) int { return r.Read() }
