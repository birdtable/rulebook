package permissionstring_test

import (
	"testing"

	"golang.org/x/tools/go/analysis/analysistest"

	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/permissionstring"
)

func TestThePlantIsReportedAndTheControlIsNot(t *testing.T) {
	for name, value := range map[string]string{
		"checks":   "auth.Require#1,auth.RequireAll#1",
		"registry": "perm",
	} {
		if err := permissionstring.Analyzer.Flags.Set(name, value); err != nil {
			t.Fatal(err)
		}
	}
	analysistest.Run(t, analysistest.TestData(), permissionstring.Analyzer, "app")
}
