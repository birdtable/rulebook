package terminalquery_test

import (
	"testing"

	"golang.org/x/tools/go/analysis/analysistest"

	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/terminalquery"
)

const project = "example.com/project/"

func TestAQuestionIsReportedByPlaceStartAndWait(t *testing.T) {
	places := project + "internal/ui$," + project + "internal/ui/," + project + "cmd/draw"
	if err := terminalquery.Analyzer.Flags.Set("rendering", places); err != nil {
		t.Fatal(err)
	}
	analysistest.Run(t, analysistest.TestData(), terminalquery.Analyzer,
		project+"cmd/tool", project+"cmd/draw", project+"internal/ui", project+"internal/ui/gauge", project+"internal/uikit")
}
