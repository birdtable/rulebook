package ledger

import "time"

// Parse reads a day in the zone the caller names.
func Parse(day string, zone *time.Location) (time.Time, error) {
	return time.ParseInLocation(time.DateOnly, day, zone)
}
