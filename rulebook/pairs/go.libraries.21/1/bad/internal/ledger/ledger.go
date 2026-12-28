package ledger

import "github.com/google/safeopen"

// Record records an entry.
func Record() {
	safeopen.Do()
}
