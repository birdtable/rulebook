package ledger

import "encoding/json"

func Decode(data []byte, out *map[string]int) error {
	return json.Unmarshal(data, out)
}
