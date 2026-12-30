package store

import "os"

func Save(path string, data []byte) error {
	return os.WriteFile(path, data, 0o600)
}

func Swap(from, to string) error {
	move := os.Rename
	return move(from, to)
}
