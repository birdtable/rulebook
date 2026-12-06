package ledger

import "os/exec"

// Sync starts the program with exec.Command.
func Sync() error {
	return exec.Command("rsync", "-a").Run()
}
