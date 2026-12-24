// inputs: ../docs/**, git

package check_test

import (
	"os"
	"os/exec"
	"testing"
)

func TestIndex(t *testing.T) {
	if _, err := os.ReadFile("../docs/index.md"); err != nil {
		t.Fatal(err)
	}
	if err := exec.Command("git", "describe").Run(); err != nil {
		t.Fatal(err)
	}
	if _, err := os.ReadFile("testdata/a.md"); err != nil {
		t.Fatal(err)
	}
}
