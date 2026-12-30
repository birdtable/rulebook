package main

import (
	"testing"

	"github.com/birdtable/rulebook/checkers/test-records/internal/pairtest"
)

func TestDeclaredStatusWritesEachAnswer(t *testing.T) {
	for side, want := range map[string][]string{
		"good": {`"item":"declared","operation":"getJob","statuses":["200","404"]`, `"operation":"getJob","status":404`},
		"bad":  {`"operation":"getJob","status":500`},
	} {
		t.Run(side, func(t *testing.T) {
			record := pairtest.Taken(t, "service.contract.6", side, "declared-status", write, "declared.json")
			pairtest.Holds(t, record, want...)
		})
	}
}
