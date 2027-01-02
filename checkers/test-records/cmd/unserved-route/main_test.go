package main

import (
	"testing"

	"github.com/birdtable/rulebook/checkers/test-records/internal/pairtest"
)

func TestUnservedRouteAsksTheDaemon(t *testing.T) {
	for side, want := range map[string][]string{
		"good": {`"caller":"other","served":false,"listed":false,"status":404,"reason":"no such route"`, `"method":"PUT","status":405,"allow":["GET"]`, `"route":"/jobs","wrote":["cache"],"cache":"cache"`},
		"bad":  {`"caller":"other","served":false,"listed":false,"status":403`},
	} {
		t.Run(side, func(t *testing.T) {
			record := pairtest.Taken(t, "daemon.access.10", side, "unserved-route", write, "routes.json")
			pairtest.Holds(t, record, want...)
		})
	}
}
