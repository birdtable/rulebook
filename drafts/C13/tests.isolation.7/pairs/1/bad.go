package fixture_test

import (
	"os"
	"testing"
)

func TestPlan(t *testing.T) {
	home, err := os.UserHomeDir()
	if err != nil {
		t.Fatal(err)
	}
	t.Log(home)
}
