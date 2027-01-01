package main

import "testing"

func TestTerm(t *testing.T) {
	termtest.Conformance(t, buildProgram(t))
}
