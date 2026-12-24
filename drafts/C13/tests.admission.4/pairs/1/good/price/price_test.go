package price_test

import (
	"example.test/app/price"
	"testing"
)

func TestTotal(t *testing.T) {
	if got := price.Total(2, 3); got != 5 {
		t.Fatal(got)
	}
	if price.Total(1, 4) != price.Total(4, 1) {
		t.Fatal("the order changed the total")
	}
}
