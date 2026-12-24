package fixture_test

import (
	"os/exec"
	"testing"
)

func TestStop(t *testing.T) {
	_ = exec.CommandContext(t.Context(), "killall", "fixtured").Run()
}
