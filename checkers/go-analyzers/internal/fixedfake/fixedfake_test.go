package fixedfake_test

import (
	"testing"

	"golang.org/x/tools/go/analysis/analysistest"

	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/fixedfake"
)

func TestAFakeThatReturnsAConstantIsReported(t *testing.T) {
	analysistest.Run(t, analysistest.TestData(), fixedfake.Analyzer, "plant")
}

func TestACloseAnErrorAZeroAndASeededAnswerAreNot(t *testing.T) {
	analysistest.Run(t, analysistest.TestData(), fixedfake.Analyzer, "control")
}
