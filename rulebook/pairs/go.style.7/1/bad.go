package ledger

import "time"

// Parse reads a day in the machine's zone.
func Parse(day string) (time.Time, error) {
	return time.ParseInLocation(time.DateOnly, day, time.Local)
}
