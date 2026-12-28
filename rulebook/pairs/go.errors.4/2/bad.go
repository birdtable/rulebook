// Command ledger closes the books.
package main

import "log"

func main() {
	stop()
}

// stop ends the run from beside main.
func stop() {
	log.Fatal("stopped")
}
