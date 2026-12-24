// inputs: ../docs/**

package check_test

import (
	"os"
	"testing"
)

func TestIndex(t *testing.T) {
	if _, err := os.ReadFile("../docs/index.md"); err != nil {
		t.Fatal(err)
	}
}
