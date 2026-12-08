package proc

import "errors"

// ErrNoProcess says no process has the id.
var ErrNoProcess = errors.New("proc: no such process")

// Stop asks the process to end. Each system has its own file behind it.
func Stop(pid int) error {
	return stop(pid)
}
