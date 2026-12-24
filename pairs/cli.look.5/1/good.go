package main

import (
	"os"

	"example.test/pair/internal/ui"
)

func main() {
	ui.Done("ledger show").Print(os.Stdout)
}
