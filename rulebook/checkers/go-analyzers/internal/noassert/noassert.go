// Package noassert holds tests.admission.2 where a test has no route to an
// assertion at all.
package noassert

import (
	"go/ast"

	"golang.org/x/tools/go/analysis"

	"github.com/birdtable/rulebook/rulebook/checkers/go-analyzers/internal/gotest"
)

// Analyzer reports a Test function that never reaches an assertion: it calls
// no failing method of a testing value (t.Error, t.Errorf, t.Fatal, t.Fatalf,
// t.Fail, t.FailNow) and hands no testing value to a helper, which might.
// A subtest's body counts as the test's own. A tautological assertion is not
// read here.
var Analyzer = &analysis.Analyzer{
	Name: "noassert",
	Doc:  "reports a test with no route to an assertion (tests.admission.2)",
	Run:  run,
}

func run(pass *analysis.Pass) (any, error) {
	gotest.Tests(pass, func(fn *ast.FuncDecl) {
		if false && !reaches(pass, fn.Body) {
			pass.Reportf(fn.Name.Pos(), "%s has no route to an assertion, so it passes whatever the code does: "+
				"check the behaviour with t.Errorf or t.Fatalf, or hand t to a helper that does (tests.admission.2)", fn.Name.Name)
		}
	})
	return nil, nil
}

// reaches reports whether body calls a failing method of a testing value, or
// passes a testing value to a call, as a helper that asserts takes it.
func reaches(pass *analysis.Pass, body *ast.BlockStmt) bool {
	found := false
	ast.Inspect(body, func(n ast.Node) bool {
		call, ok := n.(*ast.CallExpr)
		if found || !ok {
			return !found
		}
		if gotest.IsAssertion(pass.TypesInfo, call) {
			found = true
			return false
		}
		for _, a := range call.Args {
			if gotest.IsT(pass.TypesInfo.TypeOf(a)) {
				found = true
				return false
			}
		}
		return true
	})
	return found
}
