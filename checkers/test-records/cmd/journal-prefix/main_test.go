package main

import (
	"testing"

	"github.com/birdtable/rulebook/checkers/test-records/internal/pairtest"
)

func TestJournalPrefixCountsTheLinesBothWays(t *testing.T) {
	for side, want := range map[string][]string{
		"good": {`"stream_set":true,"lines":1,"prefixed":1`, `"stream_set":false,"lines":1,"prefixed":0`},
		"bad":  {`"stream_set":true,"lines":1,"prefixed":0`},
	} {
		t.Run(side, func(t *testing.T) {
			record := pairtest.Taken(t, "daemon.logging.2", side, "journal-prefix", write, "sh", "say.sh")
			pairtest.Holds(t, record, want...)
		})
	}
}
