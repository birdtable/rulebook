// Command ledger is a program outside cmd that makes a context of its own.
package main

import "context"

func main() {
	ctx := context.Background()
	_ = ctx.Err()
}
