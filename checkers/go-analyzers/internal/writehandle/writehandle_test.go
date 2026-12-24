package writehandle_test

import (
	"testing"

	"golang.org/x/tools/go/analysis/analysistest"

	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/writehandle"
)

func TestThePlantIsReportedAndTheControlIsNot(t *testing.T) {
	for flag, value := range map[string]string{"handle": "db.Open,db.Writer,db.Default,db.Pool.Take", "writers": "executor"} {
		if err := writehandle.Analyzer.Flags.Set(flag, value); err != nil {
			t.Fatal(err)
		}
	}
	analysistest.Run(t, analysistest.TestData(), writehandle.Analyzer, "plant", "executor", "page", "db")
}
