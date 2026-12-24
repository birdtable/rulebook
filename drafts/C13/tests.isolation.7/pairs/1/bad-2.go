package fixture_test

import (
	"os/exec"
	"testing"
)

func TestPlan(t *testing.T) {
	_ = exec.Command("git", "status").Run()
}
