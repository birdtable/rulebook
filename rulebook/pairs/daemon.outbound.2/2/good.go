package app

func run() {
	req.Header.Set("Authorization", fmt.Sprintf("Bearer %s", cfg.AuthToken))
	err := fmt.Errorf("unexpected %s", p.Token)
	slog.Info("sent", "to", ch.Name, "err", err)
}
