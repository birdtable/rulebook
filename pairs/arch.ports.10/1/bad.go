package ledger

// Reader reads entries.
type Reader interface {
	Read() int
}

// Source reads entries as well.
type Source interface {
	Read() int
}
