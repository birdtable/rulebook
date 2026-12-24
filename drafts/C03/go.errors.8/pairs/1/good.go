package ledger

func missing(err error) bool {
	return errors.Is(err, fs.ErrNotExist)
}
