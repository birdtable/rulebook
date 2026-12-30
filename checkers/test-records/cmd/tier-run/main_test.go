package main

import (
	"testing"

	"github.com/birdtable/rulebook/checkers/test-records/internal/pairtest"
)

func TestTierRunWritesWhatWasChosenAndWhatRan(t *testing.T) {
	for side, want := range map[string][]string{
		"good": {`"chosen":["a_test","b_test"],"all":["a_test","b_test","c_test"],"ran":["a_test","b_test"]`},
		"bad":  {`"chosen":["a_test","b_test"],"all":["a_test","b_test","c_test"],"ran":["a_test"]`},
	} {
		t.Run(side, func(t *testing.T) {
			record := pairtest.Taken(t, "gates.command.4", side, "tier-run", write, "tiers.json")
			pairtest.Holds(t, record, want...)
		})
	}
}
