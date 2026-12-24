package registrycall_test

import (
	"testing"

	"golang.org/x/tools/go/analysis/analysistest"

	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/registrycall"
)

func TestThePlantIsReportedAndTheControlIsNot(t *testing.T) {
	if err := registrycall.Analyzer.Flags.Set("register", "slot.Register,slot.Registry.Add"); err != nil {
		t.Fatal(err)
	}
	analysistest.Run(t, analysistest.TestData(), registrycall.Analyzer, "plant", "app/cmd/app", "slot",
		"app/internal/cmd/orders", "app/cmd/serve", "example/cmd/tools/lib")
}
