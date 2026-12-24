package selectinsert_test

import (
	"testing"

	"golang.org/x/tools/go/analysis/analysistest"

	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/selectinsert"
)

func TestThePlantIsReportedAndTheControlIsNot(t *testing.T) {
	analysistest.Run(t, analysistest.TestData(), selectinsert.Analyzer, "plant", "control")
}
