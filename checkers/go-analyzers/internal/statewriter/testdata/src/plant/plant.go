// Package plant writes files that another package owns.
package plant

import (
	"io/ioutil"
	"os"
	"path/filepath"

	"paths"
)

func write(data []byte) error {
	if err := os.WriteFile(paths.Ledger(), data, 0o600); err != nil { // want `writes: ask it to`
		return err
	}
	cache, err := paths.Cache()
	if err != nil {
		return err
	}
	temp := filepath.Join(cache, "next")
	return os.Rename(temp+".tmp", cache) // want `writes: ask it to` `writes: ask it to`
}

func folders(data []byte, flag int) {
	os.WriteFile(filepath.Join(filepath.Dir(paths.Ledger()), "queue"), data, 0o600)
	os.RemoveAll(filepath.Dir(paths.Ledger()))    // want `writes: ask it to`
	ioutil.WriteFile(paths.Ledger(), data, 0o600) // want `writes: ask it to`
	os.OpenFile(paths.Ledger(), os.O_RDONLY, 0)
	os.OpenFile(paths.Ledger(), os.O_RDONLY|os.O_SYNC, 0)
	os.OpenFile(paths.Ledger(), os.O_RDONLY|os.O_CREATE, 0o600) // want `writes: ask it to`
	os.OpenFile(paths.Ledger(), flag, 0o600)                    // want `writes: ask it to`
}
