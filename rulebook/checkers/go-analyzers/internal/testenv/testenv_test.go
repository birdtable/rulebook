package testenv_test

import (
	"testing"

	"golang.org/x/tools/go/analysis/analysistest"

	"github.com/birdtable/rulebook/rulebook/checkers/go-analyzers/internal/testenv"
)

func TestAChildThatInheritsTheRunsEnvironmentIsReported(t *testing.T) {
	analysistest.Run(t, analysistest.TestData(), testenv.Analyzer, "plant")
}

func TestAChildGivenItsOwnEnvironmentIsNot(t *testing.T) {
	analysistest.Run(t, analysistest.TestData(), testenv.Analyzer, "control")
}
