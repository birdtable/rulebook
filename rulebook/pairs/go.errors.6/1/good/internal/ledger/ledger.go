// Package ledger totals a ledger's lines.
package ledger

// Line is one line of a ledger.
type Line struct{ Cents int }

// Cents is what a line holds, nothing for no line.
func Cents(line *Line) int {
	if line == nil {
		return 0
	}
	return line.Cents
}
