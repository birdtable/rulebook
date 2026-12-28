// Command ledger prints the sum of the amounts it is given.
package main

import (
	"fmt"
	"os"

	"example.invalid/ledger/internal/ledger"
)

func main() {
	total, err := ledger.Sum(os.Args[1:])
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	fmt.Println(total)
}
