package app

import "os"

func clean(p string) {
	os.Remove(p)
}
