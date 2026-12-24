package control

import (
	"slices"
	"testing"
)

func TestAgainstALiteral(t *testing.T) {
	if got := Double(2); got != 4 {
		t.Errorf("Double(2) = %d, want 4", got)
	}
}

// An invariant over two different calls is a generator's, not a copy.
func TestAnInvariant(t *testing.T) {
	for n := range 10 {
		if Double(n+1) != Double(n)+2 {
			t.Errorf("Double(%d) does not step by 2", n)
		}
	}
}

func TestSlicesAgainstALiteral(t *testing.T) {
	got := []int{Double(1), Double(2)}
	if !slices.Equal(got, []int{2, 4}) {
		t.Errorf("got %v", got)
	}
}

// A variable assigned twice is not known at the comparison.
func TestReassigned(t *testing.T) {
	want := Double(5)
	want = 10
	if got := Double(5); got != want {
		t.Errorf("got %d", got)
	}
}

// expect is the test's own helper, not the code under test.
func expect(n int) int { return n + n }

func TestAgainstATestHelper(t *testing.T) {
	if expect(3) != expect(3) {
		t.Error("unreachable")
	}
}

// The two must differ.
func TestTwoCallsDiffer(t *testing.T) {
	if Double(7) == Double(7) {
		t.Fatal("repeated")
	}
	a, b := Double(8), Double(8)
	if a == b {
		t.Fatal("repeated")
	}
}

func TestTheSameTwice(t *testing.T) {
	a := Double(9)
	b := Double(9)
	//rulebook:allow tests.admission.4 the order must not move between calls
	if a != b {
		t.Error("moved")
	}
}
