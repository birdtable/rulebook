package ledger

import "example.test/pair/internal/ui"

// Close builds its refusal from a listed word and a hint.
func Close() ui.Refusal {
	return ui.Refuse(ui.WordLocked, "ledger unlock")
}
