package spec_test

import (
	"testing"

	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/spec"
)

func TestAMalformedCallIsAnError(t *testing.T) {
	for _, flag := range []string{"a/b.F", "a/b.F#0", "a/b.F#x", "a/b#1"} {
		if _, err := spec.Calls("publish", flag); err == nil {
			t.Errorf("%q was read", flag)
		}
	}
}

func TestAMethodAndAFunctionAreRead(t *testing.T) {
	got, err := spec.Calls("publish", "example.com/bus.Client.Publish#2,bus.Send#1")
	if err != nil {
		t.Fatal(err)
	}
	if got["example.com/bus.Client.Publish"] != 2 || got["bus.Send"] != 1 {
		t.Errorf("got %v", got)
	}
}

func TestAMalformedListIsAnError(t *testing.T) {
	for _, flag := range []string{"a,", ",a", "a, b", " "} {
		if _, err := spec.Items("families", flag); err == nil {
			t.Errorf("%q was read", flag)
		}
	}
	for flag, dots := range map[string]int{"a/b": 1, "a.b/c": 1, "a/b.": 1, "a/b.Type": 2} {
		if _, err := spec.Symbols("reports", flag, dots); err == nil {
			t.Errorf("%q was read", flag)
		}
	}
	if _, err := spec.Symbols("decides", "example.com/peer.Report.State", 2); err != nil {
		t.Error(err)
	}
}
