package lint

import "os"

func Four() {
	os.Remove("a")
	os.Remove("a")
	os.Remove("a")
	os.Remove("a")
}
