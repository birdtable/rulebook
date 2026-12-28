package ledger

import (
	"fmt"
	"io"
)

// Explain tells the person nothing they can act on.
func Explain(w io.Writer, mode string) {
	fmt.Fprintf(w, "invalid mode %q\n", mode)
}
