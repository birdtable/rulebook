package ledger

import "log/slog"

func Start(logger *slog.Logger, version, runID string) {
	logger.Info("run started", "version", version, "run_id", runID)
}
