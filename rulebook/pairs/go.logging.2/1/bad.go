package ledger

import "log/slog"

func Start(logger *slog.Logger, version, runID string) {
	logger.Info("run started", slog.String("version", version), slog.String("run_id", runID))
}
