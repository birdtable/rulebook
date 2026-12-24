package conf

import (
	"testing"
)

func FuzzParse(f *testing.F) {
	f.Fuzz(func(_ *testing.T, b []byte) { _, _ = Parse(b) })
}
