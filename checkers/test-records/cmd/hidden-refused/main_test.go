package main

import (
	"testing"

	"github.com/birdtable/rulebook/checkers/test-records/internal/pairtest"
)

func TestHiddenRefusedAsksEachWay(t *testing.T) {
	for side, want := range map[string][]string{
		"good": {`"item":"hidden-action","action":"delete","method":"POST","route":"/jobs/{id}","status":403`},
		"bad":  {`"item":"hidden-action","action":"delete","method":"POST","route":"/jobs/{id}","status":200`},
	} {
		t.Run(side, func(t *testing.T) {
			record := pairtest.Taken(t, "service.authz.4", side, "hidden-refused", write, "actions.json")
			pairtest.Holds(t, record, want...)
		})
	}
}
