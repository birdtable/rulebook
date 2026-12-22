package plant_test

import (
	"testing"

	"plant"
)

func TestFromOutside(t *testing.T) {
	if want, got := plant.Double(4), plant.Double(4); got != want { // want `both sides of this comparison are plant.Double\(4\)`
		t.Errorf("got %d", got)
	}
}
