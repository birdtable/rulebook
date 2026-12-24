package ledger

import "time"

// Stamp is the time an entry is stored with.
func Stamp(now time.Time) time.Time {
	return now.Local()
}
