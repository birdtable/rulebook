package main

import (
	"testing"

	"github.com/birdtable/rulebook/checkers/test-records/internal/pairtest"
)

func TestIdentityAtTheEdgeAsksEachListener(t *testing.T) {
	for side, want := range map[string][]string{
		"good": {`"listener":"own","identities":2,"status":400`, `"listener":"other","identities":1,"status":403`, `"item":"identity","keys":["person","roles"]`, `"item":"outbound","headers":["Accept"]`},
		"bad":  {`"listener":"own","identities":2,"status":200`},
	} {
		t.Run(side, func(t *testing.T) {
			record := pairtest.Taken(t, "service.authz.15", side, "identity-at-the-edge", write, "edge.json")
			pairtest.Holds(t, record, want...)
		})
	}
}
