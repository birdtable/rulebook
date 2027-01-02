//go:build server

package lint

import "os"

func OnlyOnTheServer() {
	os.Remove("tagged")
}
