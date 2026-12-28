package promptflag_test

import (
	"testing"

	"golang.org/x/tools/go/analysis/analysistest"

	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/promptflag"
)

func TestThePlantIsReportedAndTheControlIsNot(t *testing.T) {
	if err := promptflag.Analyzer.Flags.Set("prompts", "ui.Ask#2,ui.Pick#2,ui.Select#2,ui.Confirm#1"); err != nil {
		t.Fatal(err)
	}
	analysistest.Run(t, analysistest.TestData(), promptflag.Analyzer, "plant", "control", "ui")
}
