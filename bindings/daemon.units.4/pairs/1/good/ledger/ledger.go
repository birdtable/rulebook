// Package ledger is the ledger's one writer.
package ledger

import (
	"os"

	"example.com/project/paths"
)

func Write(data []byte) error { return os.WriteFile(paths.Ledger(), data, 0o600) }
