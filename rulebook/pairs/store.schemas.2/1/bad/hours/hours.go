// Package hours keeps the hours worked.
package hours

import "example.com/project/store"

type file struct {
	Days map[string]float64 `json:"days"`
}

// Save writes the hours of each day.
func Save(path string, days map[string]float64) error {
	return store.Write(path, file{Days: days})
}
