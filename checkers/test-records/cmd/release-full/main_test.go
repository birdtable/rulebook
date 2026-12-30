package main

import (
	"testing"

	"github.com/birdtable/rulebook/checkers/test-records/internal/pairtest"
)

func TestReleaseFullWritesTheReleasesInOrder(t *testing.T) {
	for side, want := range map[string][]string{
		"good": {`"tag":"v1.0.0","full":true`},
		"bad":  {`"tag":"v1.0.0","full":false`, `"tag":"v1.3.0","full":false`},
	} {
		t.Run(side, func(t *testing.T) {
			record := pairtest.Taken(t, "tests.selection.12", side, "release-full", write, "releases.jsonl")
			pairtest.Holds(t, record, want...)
		})
	}
}
