package ledger

import "sync"

// Work marks its share of the group done.
func Work(wg *sync.WaitGroup) {
	defer wg.Done()
}
