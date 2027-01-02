// Package report reads the ledger.
package report

import (
	"os"

	"example.com/project/paths"
)

func Clear() ([]byte, error) {
	return nil, os.WriteFile(paths.Ledger(), nil, 0o600)
}
