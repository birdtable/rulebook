package store

import "example.com/app/internal/atomic"

func Save(path string, data []byte) error {
	return atomic.Write(path, data)
}
