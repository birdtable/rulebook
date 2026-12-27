package proc

import "syscall"

// Stop asks the process to end and reports the system's own error number.
func Stop(pid int) syscall.Errno {
	return syscall.Errno(syscall.Kill(pid, syscall.SIGTERM))
}
