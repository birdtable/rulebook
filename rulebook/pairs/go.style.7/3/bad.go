package ledger

import (
	clock "time"
)

// Start is the day’s first moment.
func Start() clock.Time {
	return clock.Date(2026, clock.March, 1, 0, 0, 0, 0, clock.Local)
}
