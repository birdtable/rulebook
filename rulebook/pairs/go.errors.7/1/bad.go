package ledger

func load(path string) ([]byte, error) {
	b, err := os.ReadFile(path)
	if err != nil {
		slog.Error("read ledger", "err", err)
		return nil, err
	}
	return b, nil
}
