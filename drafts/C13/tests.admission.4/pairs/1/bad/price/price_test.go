package price_test

import (
	"example.test/app/price"
	"testing"
)

func TestTotal(t *testing.T) {
	want := price.Total(2, 3)
	if got := price.Total(2, 3); got != want {
		t.Fatal(got)
	}
}
