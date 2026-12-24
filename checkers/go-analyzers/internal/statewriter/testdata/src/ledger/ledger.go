// Package ledger is the files' one writer.
package ledger

import (
	"os"

	"paths"
)

func Write(data []byte) error { return os.WriteFile(paths.Ledger(), data, 0o600) }

func Read() ([]byte, error) { return os.ReadFile(paths.Ledger()) }
