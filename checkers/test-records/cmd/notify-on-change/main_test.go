package main

import (
	"testing"

	"github.com/birdtable/rulebook/checkers/test-records/internal/pairtest"
)

func TestNotifyOnChangeWritesEachPass(t *testing.T) {
	for side, want := range map[string][]string{
		"good": {`"item":"notify-setting","limit":1,"new_timers":0`, `"subject":"a","event":"full","day":"2026-01-02","bad":true,"now":"full","quiet":false,"sent":0`},
		"bad":  {`"subject":"a","event":"full","day":"2026-01-02","bad":true,"now":"full","quiet":false,"sent":1`},
	} {
		t.Run(side, func(t *testing.T) {
			record := pairtest.Taken(t, "daemon.notify.2", side, "notify-on-change", write, "setting.json", "passes.jsonl")
			pairtest.Holds(t, record, want...)
		})
	}
}
