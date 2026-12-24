package fixture_test

import (
	"os"
	"testing"
)

func TestPlan(t *testing.T) {
	if _, err := os.ReadFile("/proc/self/status"); err != nil {
		t.Fatal(err)
	}
}
