package main

import (
	"testing"

	"github.com/birdtable/rulebook/checkers/test-records/internal/pairtest"
)

func TestRunOnceWritesEachRun(t *testing.T) {
	for side, want := range map[string][]string{
		"good": {`{"item":"run","unit":"a_test","tree":"t1","system":"linux"}`, `"unit":"b_test"`},
		"bad": {`{"item":"run","unit":"a_test","tree":"t1","system":"linux"}
{"item":"run","unit":"a_test","tree":"t1","system":"linux"}`},
	} {
		t.Run(side, func(t *testing.T) {
			record := pairtest.Taken(t, "tests.selection.7", side, "run-once", write, "runs.jsonl")
			pairtest.Holds(t, record, want...)
		})
	}
}
