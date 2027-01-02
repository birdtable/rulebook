package main

import (
	"crypto/sha256"
	"fmt"
	"os"
	"testing"

	"github.com/birdtable/rulebook/checkers/test-records/internal/pairtest"
)

func TestCatalogueRegeneratedNamesWhatWasMade(t *testing.T) {
	for side, good := range map[string]bool{"good": true, "bad": false} {
		t.Run(side, func(t *testing.T) {
			got := pairtest.Items(t, pairtest.Taken(t, "service.authz.2", side, "catalogue-regenerated", write, "catalogue.json"))
			made, err := os.ReadFile(".gragas/runs/catalogue-regenerated/catalogue.generated")
			if err != nil {
				t.Fatal(err)
			}
			if (got[0]["digest"] == fmt.Sprintf("sha256:%x", sha256.Sum256(made))) != good {
				t.Errorf("committed %v, made %s", got[0]["digest"], made)
			}
		})
	}
}
