package main

import (
	"testing"

	"github.com/birdtable/rulebook/checkers/test-records/internal/pairtest"
)

func TestUnvouchedRefusedAsksEachRoute(t *testing.T) {
	for side, want := range map[string][]string{
		"good": {`"item":"unvouched","method":"GET","route":"/jobs","status":401`, `"item":"uncatalogued","method":"GET","route":"/debug","status":404`, `"listener":"own","identities":1,"status":200`},
		"bad":  {`"item":"unvouched","method":"GET","route":"/jobs","status":200`},
	} {
		t.Run(side, func(t *testing.T) {
			record := pairtest.Taken(t, "service.authz.8", side, "unvouched-refused", write, "unvouched.json")
			pairtest.Holds(t, record, want...)
		})
	}
}
