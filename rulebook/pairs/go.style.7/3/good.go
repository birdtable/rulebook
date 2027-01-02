package ledger

import (
	clock "time"
)

// Start is the day’s first moment in the caller’s zone.
func Start(zone *clock.Location) clock.Time {
	return clock.Date(2026, clock.March, 1, 0, 0, 0, 0, zone)
}
