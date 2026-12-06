package ledger

import "log/slog"

func Record(account string) {
	slog.Info("entry recorded for " + account)
}
