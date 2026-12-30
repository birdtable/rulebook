package store

import (
	"io"
	"os"

	"example.com/app/internal/journal"
)

func appendLine(f *os.File, line string) error {
	return journal.Append(f, line)
}

func rewrite(f *os.File, head []byte) error {
	if _, err := f.Seek(0, io.SeekStart); err != nil {
		return err
	}
	_, err := f.Write(head)
	return err
}
