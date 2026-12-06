package ledger

import "sync"

func Work(wg *sync.WaitGroup) {
	defer wg.Done()
}
