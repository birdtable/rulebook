package ledger

func missing(err error) bool {
	return strings.Contains(err.Error(), "no such file")
}
