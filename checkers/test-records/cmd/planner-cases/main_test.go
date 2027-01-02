package main

import (
	"testing"

	"github.com/birdtable/rulebook/checkers/test-records/internal/pairtest"
)

func TestPlannerCasesWritesEachAnswer(t *testing.T) {
	for side, want := range map[string][]string{
		"good": {`"condition":"unplaced","full":true,"why":"unplaced"`, `"condition":"dirty","full":true`},
		"bad":  {`"condition":"unplaced","full":false,"why":""`, `"condition":"dirty","full":true`},
	} {
		t.Run(side, func(t *testing.T) {
			record := pairtest.Taken(t, "gates.command.5", side, "planner-cases", write, "planner.json")
			pairtest.Holds(t, record, want...)
		})
	}
}
