package outboxpayload_test

import (
	"testing"

	"golang.org/x/tools/go/analysis/analysistest"

	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/outboxpayload"
)

func TestThePlantIsReportedAndTheControlIsNot(t *testing.T) {
	for name, value := range map[string]string{
		"write":    "outbox.Write#1",
		"contract": "events",
	} {
		if err := outboxpayload.Analyzer.Flags.Set(name, value); err != nil {
			t.Fatal(err)
		}
	}
	analysistest.Run(t, analysistest.TestData(), outboxpayload.Analyzer, "app")
}
