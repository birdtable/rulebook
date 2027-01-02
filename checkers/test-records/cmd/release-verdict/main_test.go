package main

import (
	"testing"

	"github.com/birdtable/rulebook/checkers/test-records/internal/pairtest"
)

func TestReleaseVerdictWritesTheReleaseAndItsTree(t *testing.T) {
	for side, want := range map[string][]string{
		"good": {`"tag":"v1.2.0","full":true,"tree":"`},
		"bad":  {`"tag":"v1.2.0","full":false,"tree":"`},
	} {
		t.Run(side, func(t *testing.T) {
			record := pairtest.Taken(t, "tests.selection.13", side, "release-verdict", write, "release.json", "verdict.json")
			pairtest.Holds(t, record, want...)
		})
	}
}
