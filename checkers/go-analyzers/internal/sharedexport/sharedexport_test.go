package sharedexport_test

import (
	"testing"

	"golang.org/x/tools/go/analysis/analysistest"

	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/sharedexport"
)

func TestThePlantIsReportedAndTheControlIsNot(t *testing.T) {
	for name, value := range map[string]string{
		"exports": "lack.Open,lack.Store.Close,have.Open,have.Store.Close",
	} {
		if err := sharedexport.Analyzer.Flags.Set(name, value); err != nil {
			t.Fatal(err)
		}
	}
	analysistest.Run(t, analysistest.TestData(), sharedexport.Analyzer, "lack", "have")
}
