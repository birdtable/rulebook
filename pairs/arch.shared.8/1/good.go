package shared

import (
	"os"

	"example.com/app/internal/atomic"
)

func Export(path string, data []byte) error {
	return atomic.Write(path, data)
}

func Scratch() (*os.File, error) {
	return os.CreateTemp("", "scratch")
}

func Keep(from, to string) error {
	return os.Rename(from, to)
}
