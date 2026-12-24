package bodycap_test

import (
	"path/filepath"
	"testing"

	"golang.org/x/tools/go/analysis/analysistest"

	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/bodycap"
)

func TestAServerThatReadsABodyWithNoCapIsReported(t *testing.T) {
	analysistest.Run(t, filepath.Join(analysistest.TestData(), "src"), bodycap.Analyzer,
		"./plant/handlers", "./plant/served", "./plant/form", "./plant/value")
}

func TestACappedServerAndAFunctionThatIsNoHandlerAreNot(t *testing.T) {
	analysistest.Run(t, filepath.Join(analysistest.TestData(), "src"), bodycap.Analyzer,
		"./control/wrapped", "./control/capping", "./control/middleware", "./control/each", "other")
}
