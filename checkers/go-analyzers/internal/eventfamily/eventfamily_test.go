package eventfamily_test

import (
	"testing"

	"golang.org/x/tools/go/analysis/analysistest"

	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/eventfamily"
)

func TestThePlantIsReportedAndTheControlIsNot(t *testing.T) {
	for name, value := range map[string]string{
		"publish":  "bus.Client.Publish#1",
		"families": "order",
	} {
		if err := eventfamily.Analyzer.Flags.Set(name, value); err != nil {
			t.Fatal(err)
		}
	}
	analysistest.Run(t, analysistest.TestData(), eventfamily.Analyzer, "app")
}
