package spec_test

import (
	"go/ast"
	"strings"
	"testing"

	"golang.org/x/tools/go/analysis"
	"golang.org/x/tools/go/analysis/analysistest"

	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/spec"
)

type kept struct{ said []string }

func (k *kept) Errorf(format string, args ...any) { k.said = append(k.said, format) }

// A position that no argument can stand at, and arguments that come all from
// one call, are said, not passed over.
func TestArgumentsThatCannotBeReadAreSaid(t *testing.T) {
	probe := func(at int) *analysis.Analyzer {
		return &analysis.Analyzer{Name: "probe", Doc: "probe", Run: func(pass *analysis.Pass) (any, error) {
			return nil, spec.Arguments(pass, map[string]int{"calls.Send": at}, "a.b.1", func(ast.Expr) {})
		}}
	}
	analysistest.Run(t, analysistest.TestData(), probe(2), "calls")
	k := &kept{}
	for _, result := range analysistest.Run(k, analysistest.TestData(), probe(3), "calls") {
		if result.Err == nil || !strings.Contains(result.Err.Error(), "argument 3") {
			t.Fatalf("no error for a position past the parameters: %v", result.Err)
		}
	}
}
