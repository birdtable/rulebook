package moveflush_test

import (
	"testing"

	"golang.org/x/tools/go/analysis/analysistest"

	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/moveflush"
)

func TestThePlantIsReportedAndTheControlIsNot(t *testing.T) {
	analysistest.Run(t, analysistest.TestData(), moveflush.Analyzer, "plant", "control", "ring")
}
