package wallclock_test

import (
	"testing"

	"golang.org/x/tools/go/analysis/analysistest"

	"github.com/birdtable/rulebook/rulebook/checkers/go-analyzers/internal/wallclock"
)

func TestAWallClockReadingThatJudgesATestIsReported(t *testing.T) {
	analysistest.Run(t, analysistest.TestData(), wallclock.Analyzer, "plant")
}

func TestCountedWorkAPrintedTimeAndAMarkedWaitAreNot(t *testing.T) {
	analysistest.Run(t, analysistest.TestData(), wallclock.Analyzer, "control")
}
