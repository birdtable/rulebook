// Package hours keeps the hours worked.
package hours

import "example.com/project/store"

const version = 2

type file struct {
	Version int                `json:"version"`
	Days    map[string]float64 `json:"days"`
}

// Save writes the hours of each day.
func Save(path string, days map[string]float64) error {
	return store.Write(path, file{Version: version, Days: days})
}
