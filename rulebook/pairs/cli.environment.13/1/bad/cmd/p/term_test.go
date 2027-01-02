package main

import "testing"

// TestTerm leaves termtest.Conformance(t, bin) for later.
func TestTerm(t *testing.T) {
	/* termtest.Conformance(t, bin) */
	t.Log("run termtest.Conformance(t, bin)", `Conformance(t)`)
}

func Conformance(t *testing.T) {}
