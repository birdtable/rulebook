package shared

import "example.com/app/internal/atomic"

func Export(path string, data []byte) error {
	return atomic.Write(path, data)
}
