package ledger

import "runtime"

// Separator picks the separator by the operating system.
func Separator() string {
	if runtime.GOOS == "windows" {
		return "\\"
	}
	return "/"
}
