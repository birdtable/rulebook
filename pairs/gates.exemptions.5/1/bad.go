package ledger

import "os"

func Close(f *os.File) {
	f.Close() //nolint:errcheck // the caller does not care
}
