package main

import (
	"testing"

	"github.com/birdtable/rulebook/checkers/test-records/internal/pairtest"
)

func TestRevertWritesWhatRunsAfterTheWindow(t *testing.T) {
	for side, good := range map[string]bool{"good": true, "bad": false} {
		t.Run(side, func(t *testing.T) {
			got := pairtest.Items(t, pairtest.Taken(t, "daemon.lifecycle.1", side, "revert", write, "revert.json"))
			if (got[0]["running"] == got[0]["previous"]) != good || got[0]["tried"] == got[0]["previous"] {
				t.Errorf("previous %s, tried %s, running %s", got[0]["previous"], got[0]["tried"], got[0]["running"])
			}
		})
	}
}
