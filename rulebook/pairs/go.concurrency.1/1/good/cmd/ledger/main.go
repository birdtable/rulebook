// Command ledger makes the context at the edge, under cmd.
package main

import "context"

func main() {
	ctx := context.Background()
	_ = ctx.Err()
}
