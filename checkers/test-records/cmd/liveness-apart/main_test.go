package main

import (
	"testing"

	"github.com/birdtable/rulebook/checkers/test-records/internal/pairtest"
)

func TestLivenessApartAsksWithEachDependencyBroken(t *testing.T) {
	for side, want := range map[string][]string{
		"good": {`"item":"broken","dependency":"database","liveness":200,"readiness":503`},
		"bad":  {`"item":"broken","dependency":"database","liveness":503,"readiness":503`},
	} {
		t.Run(side, func(t *testing.T) {
			record := pairtest.Taken(t, "service.health.1", side, "liveness-apart", write, "health.json")
			pairtest.Holds(t, record, want...)
		})
	}
}
