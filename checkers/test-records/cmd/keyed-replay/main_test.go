package main

import (
	"testing"

	"github.com/birdtable/rulebook/checkers/test-records/internal/pairtest"
)

func TestKeyedReplayCallsAgainAndAnotherRequest(t *testing.T) {
	for side, good := range map[string]bool{"good": true, "bad": false} {
		t.Run(side, func(t *testing.T) {
			got := pairtest.Items(t, pairtest.Taken(t, "daemon.resilience.4", side, "keyed-replay", write, "replay.json"))
			first, again, other := got[1], got[2], got[3]
			if (first["state"] == again["state"]) != good || (other["conflict"] == true) != good {
				t.Errorf("first %v, again %v, other %v", first, again, other)
			}
		})
	}
}
