package plant

import (
	"fmt"

	"ui"
)

// A test may ask with no flag and read what it fed in.
func askInTest() {
	var answer string
	ui.Ask("Name?", "")
	fmt.Scanln(&answer)
}
