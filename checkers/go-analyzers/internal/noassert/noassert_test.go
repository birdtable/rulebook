package noassert_test

import (
	"testing"

	"golang.org/x/tools/go/analysis/analysistest"

	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/noassert"
)

func TestATestWithNoRouteToAnAssertionIsReported(t *testing.T) {
	analysistest.Run(t, analysistest.TestData(), noassert.Analyzer, "plant")
}

func TestATestThatAssertsOrHandsTToAHelperIsNot(t *testing.T) {
	analysistest.Run(t, analysistest.TestData(), noassert.Analyzer, "control")
}
