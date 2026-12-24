package ledger

import "example.test/pair/internal/ui"

// Close types the word of its refusal.
func Close() ui.Refusal {
	return ui.Refusal{Word: "locked"}
}
