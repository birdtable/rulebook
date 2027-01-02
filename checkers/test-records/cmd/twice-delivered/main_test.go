package main

import (
	"testing"

	"github.com/birdtable/rulebook/checkers/test-records/internal/pairtest"
)

func TestTwiceDeliveredWritesTheStateEachTime(t *testing.T) {
	for side, good := range map[string]bool{"good": true, "bad": false} {
		t.Run(side, func(t *testing.T) {
			got := pairtest.Items(t, pairtest.Taken(t, "service.consumers.1", side, "twice-delivered", write, "delivery.json"))
			before, first, second := got[0], got[1], got[2]
			if before["state"] == first["state"] || (first["state"] == second["state"]) != good ||
				second["taken"] != float64(2) {
				t.Errorf("before %v, first %v, second %v", before, first, second)
			}
		})
	}
}
