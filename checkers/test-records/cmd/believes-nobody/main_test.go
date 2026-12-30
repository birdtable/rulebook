package main

import (
	"testing"

	"github.com/birdtable/rulebook/checkers/test-records/internal/pairtest"
)

func TestBelievesNobodyWritesEachStart(t *testing.T) {
	for side, want := range map[string][]string{
		"good": {`"given":"missing","listeners":0`},
		"bad":  {`"given":"missing","listeners":1`},
	} {
		t.Run(side, func(t *testing.T) {
			record := pairtest.Taken(t, "daemon.access.9", side, "believes-nobody", write, "trust.json")
			pairtest.Holds(t, record, want...)
		})
	}
}
