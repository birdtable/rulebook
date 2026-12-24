package plant

import (
	"reflect"
	"testing"
)

func TestWantFromTheSameCall(t *testing.T) {
	want := Double(2)
	got := Double(2)
	if got != want { // want `both sides of this comparison are Double\(2\), the code under test`
		t.Errorf("got %d, want %d", got, want)
	}
}

func TestTheCallOnBothSides(t *testing.T) {
	if Double(3) != Double(3) { // want `both sides of this comparison are Double\(3\)`
		t.Error("Double is not stable")
	}
}

func TestDeepEqualOfTheSameResult(t *testing.T) {
	got, _ := Split("a")
	want, _ := Split("a")
	if !reflect.DeepEqual(got, want) { // want `both sides of this comparison are Split\("a"\)`
		t.Errorf("got %q", got)
	}
}
