package ledger

import "os"

func Uptime(state string) ([]byte, error) {
	return os.ReadFile(state + "/uptime")
}
