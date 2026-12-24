package store

import (
	"io"
	"os"
)

func appendLine(f *os.File, line string) error {
	if _, err := f.Seek(0, io.SeekEnd); err != nil {
		return err
	}
	_, err := f.Write([]byte(line))
	return err
}
