package leakcheck_test

import (
	"testing"

	"golang.org/x/tools/go/analysis/analysistest"

	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/leakcheck"
)

func TestAGoroutineInAPackageWithNoLeakCheckIsReported(t *testing.T) {
	analysistest.Run(t, analysistest.TestData(), leakcheck.Analyzer, "plant/untested", "plant/unchecked", "plant/library", "plant/redirected")
}

func TestAPackageWithALeakCheckOrNoGoroutineIsNot(t *testing.T) {
	if err := leakcheck.Analyzer.Flags.Set("helpers", "testkit.Main"); err != nil {
		t.Fatal(err)
	}
	analysistest.Run(t, analysistest.TestData(), leakcheck.Analyzer,
		"control/main", "control/each", "control/outer", "control/helped", "control/idle")
}
