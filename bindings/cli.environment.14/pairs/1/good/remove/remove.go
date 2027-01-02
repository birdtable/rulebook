// Package remove asks before it removes.
package remove

import "example.com/project/ui"

func Sure() bool {
	return ui.Ask("Remove it?", "--yes")
}
