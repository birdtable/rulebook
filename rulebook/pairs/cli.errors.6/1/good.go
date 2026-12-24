package ledger

import (
	"fmt"
	"io"
)

// Explain names what was seen and what is valid.
func Explain(w io.Writer, mode string) {
	fmt.Fprintf(w, "mode is %q; mode must be fast or slow\n", mode)
}
