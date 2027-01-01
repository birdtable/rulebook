package ledger

import "os"

func Uptime() ([]byte, error) {
	return os.ReadFile("/proc/uptime")
}
