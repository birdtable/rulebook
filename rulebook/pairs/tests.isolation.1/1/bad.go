package ledger

import (
	"os"
	"os/exec"
	"testing"
)

func TestLedger(t *testing.T) {
	cmd := exec.Command("ledger")
	cmd.Env = append(os.Environ(), "HOME="+t.TempDir())
	_ = cmd.Run()
}
