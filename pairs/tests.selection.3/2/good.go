// inputs: git

package check_test

import (
	"os/exec"
	"testing"
)

func TestVersion(t *testing.T) {
	if err := exec.Command("git", "describe").Run(); err != nil {
		t.Fatal(err)
	}
}
