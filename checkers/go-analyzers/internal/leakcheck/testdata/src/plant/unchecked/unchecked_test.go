package unchecked

import "testing"

// A goroutine of a test is not the package's.
func TestStart(t *testing.T) {
	go Start()
}
