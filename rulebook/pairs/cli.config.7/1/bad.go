package ledger

import (
	"flag"
)

func Check() bool {
	return flag.Bool("x", false, "") != nil
}
