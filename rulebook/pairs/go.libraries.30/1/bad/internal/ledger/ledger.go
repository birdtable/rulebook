package ledger

import "github.com/prometheus/procfs"

// Record records an entry.
func Record() {
	procfs.Do()
}
