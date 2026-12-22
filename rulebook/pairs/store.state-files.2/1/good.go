package store

import (
	"os"

	"example.com/app/internal/atomic"
)

func Save(path string, data []byte) error {
	return atomic.Write(path, data)
}

func Load(path string) ([]byte, error) {
	return os.ReadFile(path)
}
