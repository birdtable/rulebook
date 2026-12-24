package reportfield_test

import (
	"testing"

	"golang.org/x/tools/go/analysis/analysistest"

	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/reportfield"
)

func TestThePlantIsReportedAndTheControlIsNot(t *testing.T) {
	for name, value := range map[string]string{
		"deciding": "decide",
		"reports":  "peer.Report",
		"decides":  "peer.Report.State",
	} {
		if err := reportfield.Analyzer.Flags.Set(name, value); err != nil {
			t.Fatal(err)
		}
	}
	analysistest.Run(t, analysistest.TestData(), reportfield.Analyzer, "decide", "show")
}
