package statewriter_test

import (
	"testing"

	"golang.org/x/tools/go/analysis/analysistest"

	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/statewriter"
)

func TestThePlantIsReportedAndTheControlIsNot(t *testing.T) {
	if err := statewriter.Analyzer.Flags.Set("writers", "paths.Ledger@ledger,paths.Cache@ledger"); err != nil {
		t.Fatal(err)
	}
	analysistest.Run(t, analysistest.TestData(), statewriter.Analyzer, "plant", "ledger")
}
