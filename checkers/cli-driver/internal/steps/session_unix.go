//go:build unix

package steps

import (
	"os/exec"
	"syscall"
)

// ownSession starts cmd in a session with no controlling terminal, which ptytest keeps.
func ownSession(cmd *exec.Cmd) { cmd.SysProcAttr = &syscall.SysProcAttr{Setsid: true} }
