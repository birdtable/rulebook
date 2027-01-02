package main

import (
	"testing"

	"github.com/birdtable/rulebook/checkers/test-records/internal/pairtest"
)

func TestOrphansWritesWhatAStartLeft(t *testing.T) {
	for side, want := range map[string][]string{
		"good": {`"id":"run/socket.orphan","owned":false,"before":true,"after":false`, `"id":"run/lock.owned","owned":true,"before":true,"after":true`},
		"bad":  {`"id":"run/socket.orphan","owned":false,"before":true,"after":true`},
	} {
		t.Run(side, func(t *testing.T) {
			record := pairtest.Taken(t, "daemon.lifecycle.6", side, "orphans", write, "orphans.json")
			pairtest.Holds(t, record, want...)
		})
	}
}
