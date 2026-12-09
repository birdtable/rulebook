package forward_test

import (
	"testing"

	"golang.org/x/tools/go/analysis/analysistest"

	"github.com/birdtable/rulebook/rulebook/checkers/go-analyzers/internal/forward"
)

func TestAPassThroughIsReported(t *testing.T) {
	analysistest.Run(t, analysistest.TestData(), forward.Analyzer, "plant")
}

func TestAFunctionThatConvertsOrDoesWorkIsNot(t *testing.T) {
	analysistest.Run(t, analysistest.TestData(), forward.Analyzer, "control")
}
