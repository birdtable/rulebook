package ledger

// Reader reads entries.
type Reader interface {
	Read() int
}
