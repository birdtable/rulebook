package daemon

import "log"

func Record(account string) {
	log.Printf("entry recorded for %s", account)
}
