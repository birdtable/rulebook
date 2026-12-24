package ledger

import (
	"os/exec"
	"testing"
)

func TestStatus(t *testing.T) {
	if err := exec.Command("git", "-C", t.TempDir(), "init").Run(); err != nil {
		t.Fatal(err)
	}
}

func TestLog(t *testing.T) {
	if err := exec.CommandContext(t.Context(), "git", "-C", t.TempDir(), "log").Run(); err != nil {
		t.Fatal(err)
	}
}
