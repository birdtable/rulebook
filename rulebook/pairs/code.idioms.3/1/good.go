package ledger

type Kind int

const (
	Debit Kind = iota
	Credit
)

func Sign(k Kind) int {
	switch k {
	case Debit:
		return -1
	case Credit:
		return 1
	}
	return 0
}
