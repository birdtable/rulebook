package conf

import (
	"testing"
)

func FuzzParse(f *testing.F) {
	f.Add([]byte("a = 1"))
	f.Fuzz(func(_ *testing.T, b []byte) { _, _ = Parse(b) })
}
