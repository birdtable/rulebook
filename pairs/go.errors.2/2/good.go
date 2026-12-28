package ledger

import (
	"encoding/json"
	"fmt"
)

func Decode(data []byte, out *map[string]int) error {
	if err := json.Unmarshal(data, out); err != nil {
		return fmt.Errorf("decode ledger: %w", err)
	}
	return nil
}
