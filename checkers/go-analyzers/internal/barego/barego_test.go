package barego_test

import (
	"testing"

	"golang.org/x/tools/go/analysis/analysistest"

	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/barego"
)

func TestThePlantIsReportedAndTheControlIsNot(t *testing.T) {
	if err := barego.Analyzer.Flags.Set("owners", "run"); err != nil {
		t.Fatal(err)
	}
	analysistest.Run(t, analysistest.TestData(), barego.Analyzer, "app", "run")
}
