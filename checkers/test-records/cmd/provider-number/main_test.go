package main

import (
	"testing"

	"github.com/birdtable/rulebook/checkers/test-records/internal/pairtest"
)

func TestProviderNumberWritesEachAnswer(t *testing.T) {
	for side, want := range map[string][]string{
		"good": {`"at":"setup","mine":2,"theirs":1,"drawn":0`},
		"bad":  {`"at":"setup","mine":2,"theirs":1,"drawn":3`},
	} {
		t.Run(side, func(t *testing.T) {
			record := pairtest.Taken(t, "daemon.lifecycle.7", side, "provider-number", write, "provider.json")
			pairtest.Holds(t, record, want...)
		})
	}
}
