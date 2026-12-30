package p

import "testing"

func FuzzRead(f *testing.F) {
	f.Add([]byte("a"))
}
