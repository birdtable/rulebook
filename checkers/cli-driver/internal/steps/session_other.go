//go:build !unix

package steps

import "os/exec"

// ownSession has nothing to set where there are no sessions. A case is run on Linux alone.
func ownSession(*exec.Cmd) {}
