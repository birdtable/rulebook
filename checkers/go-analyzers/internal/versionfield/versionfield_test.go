package versionfield_test

import (
	"testing"

	"golang.org/x/tools/go/analysis/analysistest"

	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/versionfield"
)

func TestThePlantIsReportedAndTheControlIsNot(t *testing.T) {
	if err := versionfield.Analyzer.Flags.Set("write", "store.Write:2,store.File.Save:1,store.Put:2"); err != nil {
		t.Fatal(err)
	}
	analysistest.Run(t, analysistest.TestData(), versionfield.Analyzer, "plant", "control")
}
