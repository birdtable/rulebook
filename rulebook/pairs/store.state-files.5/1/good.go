package store

import (
	"os"

	"example.com/app/internal/journal"
)

func appendLine(f *os.File, line string) error {
	return journal.Append(f, line)
}
