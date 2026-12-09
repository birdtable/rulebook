package selfexpect_test

import (
	"testing"

	"golang.org/x/tools/go/analysis/analysistest"

	"github.com/birdtable/rulebook/rulebook/checkers/go-analyzers/internal/selfexpect"
)

func TestAnExpectedValueFromTheCodeUnderTestIsReported(t *testing.T) {
	analysistest.Run(t, analysistest.TestData(), selfexpect.Analyzer, "plant")
}

func TestAnExpectedValueFromALiteralOrAnotherSourceIsNot(t *testing.T) {
	analysistest.Run(t, analysistest.TestData(), selfexpect.Analyzer, "control")
}
