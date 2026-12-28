package ledger

import "os"

func Close(f *os.File) {
	f.Close()
}
