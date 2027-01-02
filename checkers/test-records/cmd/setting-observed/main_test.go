package main

import (
	"testing"

	"github.com/birdtable/rulebook/checkers/test-records/internal/pairtest"
)

func TestSettingObservedPrintsAgainAndChanged(t *testing.T) {
	for side, good := range map[string]bool{"good": true, "bad": false} {
		t.Run(side, func(t *testing.T) {
			got := pairtest.Items(t, pairtest.Taken(t, "gates.plants.11", side, "setting-observed", write, "settings.json"))
			if got[0]["emitted"] != got[0]["repeat"] || (got[0]["changed"] != got[0]["emitted"]) != good {
				t.Errorf("probe %v", got[0])
			}
		})
	}
}
