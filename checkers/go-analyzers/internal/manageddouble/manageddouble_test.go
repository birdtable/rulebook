package manageddouble_test

import (
	"testing"

	"golang.org/x/tools/go/analysis/analysistest"

	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/manageddouble"
)

func set(t *testing.T) {
	t.Helper()
	if err := manageddouble.Analyzer.Flags.Set("managed", "queue.Queue,plant.Port"); err != nil {
		t.Fatal(err)
	}
}

func TestADoubleOfAManagedInterfaceIsReported(t *testing.T) {
	set(t)
	analysistest.Run(t, analysistest.TestData(), manageddouble.Analyzer, "plant")
}

func TestAWrapperAndAnOrdinaryTypeAreNot(t *testing.T) {
	set(t)
	analysistest.Run(t, analysistest.TestData(), manageddouble.Analyzer, "control")
}
