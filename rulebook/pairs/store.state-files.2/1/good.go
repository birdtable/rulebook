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

func Retitle(store *Index, from, to string) error {
	return store.Rename(from, to)
}

func Spool(dir string) (*os.File, error) {
	return os.CreateTemp(dir, "spool-")
}
