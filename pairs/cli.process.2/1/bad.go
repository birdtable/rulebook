package runner

import "os/exec"

// Sync runs rsync with no context, so nothing ends it.
func Sync(target string) error {
	return exec.Command("/usr/bin/rsync", "-a", "--", target).Run()
}
