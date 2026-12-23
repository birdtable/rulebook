package ledger

import (
	"os"
	"os/exec"
	"strings"
	"testing"
)

func TestStatus(t *testing.T) {
	cmd := exec.Command("git", "-C", t.TempDir(), "init")
	for _, value := range os.Environ() {
		if !strings.HasPrefix(value, "GIT_") {
			cmd.Env = append(cmd.Env, value)
		}
	}
	if err := cmd.Run(); err != nil {
		t.Fatal(err)
	}
}

func TestLog(t *testing.T) {
	cmd := exec.CommandContext(t.Context(), "git", "-C", t.TempDir(), "log")
	cmd.Env = []string{"HOME=" + t.TempDir()}
	if err := cmd.Run(); err != nil {
		t.Fatal(err)
	}
}
