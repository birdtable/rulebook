// Package lines reads what a project's tools wrote one JSON object a line.
package lines

import (
	"encoding/json/v2"
	"fmt"
	"os"
	"strings"
)

// Read reads each line of the file at path as a T. A member T does not have is an error.
func Read[T any](path string) ([]T, error) {
	text, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	var out []T
	number := 0
	for line := range strings.Lines(string(text)) {
		number++
		if strings.TrimSpace(line) == "" {
			continue
		}
		var one T
		if err := json.Unmarshal([]byte(line), &one, json.RejectUnknownMembers(true)); err != nil {
			return nil, fmt.Errorf("%s:%d: %w", path, number, err)
		}
		out = append(out, one)
	}
	return out, nil
}
