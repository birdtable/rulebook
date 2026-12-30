package main

import (
	"testing"

	"github.com/birdtable/rulebook/checkers/test-records/internal/pairtest"
)

func TestSkipsWritesEachSkip(t *testing.T) {
	for side, want := range map[string][]string{
		"good": {`"inputs":["b.go"],"tree":"t1","why":"unchanged"`},
		"bad":  {`"inputs":["b.go"],"tree":"t1","why":""`},
	} {
		t.Run(side, func(t *testing.T) {
			record := pairtest.Taken(t, "tests.selection.9", side, "skips", write, "skips.jsonl")
			pairtest.Holds(t, record, want...)
		})
	}
}
