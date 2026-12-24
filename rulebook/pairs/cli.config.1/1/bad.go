package ledger

import "os"

// Mode reads its own setting.
func Mode() string {
	if mode, ok := os.LookupEnv("LEDGER_MODE"); ok {
		return mode
	}
	return "fast"
}
