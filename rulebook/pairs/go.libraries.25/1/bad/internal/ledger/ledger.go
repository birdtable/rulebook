package ledger

import "github.com/juju/fslock"

// Record records an entry.
func Record() {
	fslock.Do()
}
