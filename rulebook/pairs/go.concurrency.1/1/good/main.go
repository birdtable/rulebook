// Command ledger makes the context at the edge, at the git root.
package main

import "context"

func main() {
	ctx := context.Background()
	_ = ctx.Err()
}
