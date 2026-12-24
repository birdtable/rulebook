package app

import "os"

func clean(p string) {
	os.Remove(p) //nolint:errcheck // the file may already be gone; exit: docs/client.md; owner: web-team; expires: 2027-06-30
}
