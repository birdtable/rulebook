package ledger

import "os"

// Read gives the ledger.
func Read(path string) ([]byte, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return []byte{}, nil
	}
	return data, nil
}
