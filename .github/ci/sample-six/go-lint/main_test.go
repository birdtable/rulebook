package lint

import (
	"os"
	"testing"
)

func TestRemove(t *testing.T) {
	os.Remove("in-a-test")
}
