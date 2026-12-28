package ledger

import (
	"fmt"
	"io"
)

// Report writes through the writer it was given.
func Report(w io.Writer, total int) {
	fmt.Fprintln(w, "total:", total)
}
