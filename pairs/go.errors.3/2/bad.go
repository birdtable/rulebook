package ledger

import "encoding/json"

func Decode(data []byte, out *map[string]int) {
	json.Unmarshal(data, out)
}
