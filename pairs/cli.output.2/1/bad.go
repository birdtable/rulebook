package ledger

import "encoding/json"

// Summary writes JSON from a package that is not the root command.
func Summary(total int) ([]byte, error) {
	return json.Marshal(map[string]int{"total": total})
}
