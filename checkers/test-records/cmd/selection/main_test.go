package main

import (
	"testing"

	"github.com/birdtable/rulebook/checkers/test-records/internal/pairtest"
)

func TestSelectionAsksAgainWithAPathPlanted(t *testing.T) {
	for side, want := range map[string][]string{
		"good": {`{"item":"selection","changed":[],"unplaced":[],"chosen":[],"all":["a_test","b_test"],"reasons":[]}`, `{"item":"planted","changed":["planted.unknown"],"unplaced":["planted.unknown"],"chosen":["a_test","b_test"],"all":["a_test","b_test"],"reasons":["planted.unknown"]}`},
		"bad":  {`{"item":"planted","changed":["planted.unknown"],"unplaced":["planted.unknown"],"chosen":[],"all":["a_test","b_test"],"reasons":[]}`},
	} {
		t.Run(side, func(t *testing.T) {
			record := pairtest.Taken(t, "tests.selection.2", side, "selection", write, "selection.json")
			pairtest.Holds(t, record, want...)
		})
	}
}
