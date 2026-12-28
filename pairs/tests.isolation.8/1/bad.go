package fixture_test

import (
	"os/exec"
	"testing"
)

func TestStop(t *testing.T) {
	if err := exec.Command("pkill", "-f", "fixtured").Run(); err != nil {
		t.Fatal(err)
	}
}
