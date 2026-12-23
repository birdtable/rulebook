package ledger

// Source is the port an adapter fills.
type Source interface {
	Rates() ([]string, error)
}

// Rates asks the rate service.
func Rates(s Source) ([]string, error) {
	return s.Rates()
}
