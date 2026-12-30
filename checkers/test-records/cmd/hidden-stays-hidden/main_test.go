package main

import (
	"testing"

	"github.com/birdtable/rulebook/checkers/test-records/internal/pairtest"
)

func TestHiddenStaysHiddenAsksListsReadsAndRefusals(t *testing.T) {
	for side, want := range map[string][]string{
		"good": {`"returned":["1"]`, `"item":"single-read","id":"2","status":404`, `"state":"hidden","status":404`},
		"bad":  {`"item":"single-read","id":"2","status":403`, `"state":"hidden","status":403`},
	} {
		t.Run(side, func(t *testing.T) {
			record := pairtest.Taken(t, "service.authz.14", side, "hidden-stays-hidden", write, "hidden.json")
			pairtest.Holds(t, record, want...)
		})
	}
}
