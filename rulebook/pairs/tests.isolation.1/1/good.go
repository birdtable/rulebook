package ledger

import (
	"os"
	"os/exec"
	"testing"
)

func TestLedger(t *testing.T) {
	cmd := exec.Command("ledger")
	cmd.Env = []string{"HOME=" + t.TempDir(), "PATH=" + os.Getenv("PATH")}
	_ = cmd.Run()
}
