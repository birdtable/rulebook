package conf

import (
	"testing"
)

func FuzzParseLine(f *testing.F) {
	f.Fuzz(func(_ *testing.T, s string) { _, _ = ParseLine(s) })
}
