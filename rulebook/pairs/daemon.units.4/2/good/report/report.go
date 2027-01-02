// Package report reads the ledger.
package report

import (
	"os"

	"example.com/project/paths"
)

func Clear() ([]byte, error) {
	return os.ReadFile(paths.Ledger())
}
