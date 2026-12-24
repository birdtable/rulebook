package conf

import (
	"testing"
)

func TestParse(t *testing.T) {
	if _, err := Parse(nil); err != nil {
		t.Fatal(err)
	}
}
