// Package store writes the program's files.
package store

import (
	"encoding/json"
	"os"
)

// Write puts value in the file at path, as it is given.
func Write(path string, value any) error {
	text, err := json.Marshal(value)
	if err != nil {
		return err
	}
	return os.WriteFile(path, text, 0o600)
}
