package ledger

import "os"

// Record records an entry.
func Record(dir string) error {
	root, err := os.OpenRoot(dir)
	if err != nil {
		return err
	}
	return root.Close()
}
