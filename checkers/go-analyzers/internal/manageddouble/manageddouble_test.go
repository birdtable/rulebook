package manageddouble_test

import (
	"strings"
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

type said struct{}

func (said) Errorf(string, ...any) {}

func TestANameThatIsNoInterfaceIsAnError(t *testing.T) {
	if err := manageddouble.Analyzer.Flags.Set("managed", "queue.Client"); err != nil {
		t.Fatal(err)
	}
	// The package without its test files does not reach the queue.
	for _, result := range analysistest.Run(said{}, analysistest.TestData(), manageddouble.Analyzer, "plant") {
		if result.Err != nil && strings.Contains(result.Err.Error(), "no interface with a method") {
			return
		}
	}
	t.Fatal("no error for a struct named as managed")
}
