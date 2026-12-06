package ledger

import (
	"golang.org/x/term"
)

func Check(fd int) bool {
	return term.IsTerminal(fd)
}
