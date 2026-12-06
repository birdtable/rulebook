package ledger

import "log/slog"

func Record(logger *slog.Logger, account string) {
	logger.Info("entry recorded", "account", account)
}
