package ledger

import "os"

func open() (*os.File, error) { return os.Open("ledger") }
