package fixedport_test

import (
	"testing"

	"golang.org/x/tools/go/analysis/analysistest"

	"github.com/birdtable/rulebook/rulebook/checkers/go-analyzers/internal/fixedport"
)

func TestAListenerOnAnAddressTheTestChoosesIsReported(t *testing.T) {
	analysistest.Run(t, analysistest.TestData(), fixedport.Analyzer, "plant")
}

func TestAListenerOnPortZeroOrATempSocketIsNot(t *testing.T) {
	analysistest.Run(t, analysistest.TestData(), fixedport.Analyzer, "control")
}
