package main

import (
	"encoding/json/v2"
	"strings"
	"testing"

	"github.com/birdtable/rulebook/checkers/test-records/internal/pairtest"
)

func TestOracleWritesTheSelectorAsItIsNow(t *testing.T) {
	for side, same := range map[string]bool{"good": true, "bad": false} {
		t.Run(side, func(t *testing.T) {
			record := pairtest.Taken(t, "tests.selection.10", side, "oracle", write, "judged.json", "select.sh")
			pairtest.Holds(t, record, `"item":"oracle"`, `"corpus":2`, `"misses":0`)
			var got map[string]any
			_, item, _ := strings.Cut(strings.TrimSpace(record), "\n")
			if err := json.Unmarshal([]byte(item), &got); err != nil {
				t.Fatal(err)
			}
			if (got["selector"] == got["judged"]) != same {
				t.Errorf("selector %s, judged %s", got["selector"], got["judged"])
			}
		})
	}
}
