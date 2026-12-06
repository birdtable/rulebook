package ledger

type Entry struct{ A, B, C, D, E, F, G int }

func New(e Entry) int {
	return e.A
}
