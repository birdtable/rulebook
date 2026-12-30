// Package slices is a small stand-in, so that the example loads with no download.
package slices

// Contains says whether v is in s.
func Contains[S ~[]E, E comparable](s S, v E) bool {
	for _, e := range s {
		if e == v {
			return true
		}
	}
	return false
}
