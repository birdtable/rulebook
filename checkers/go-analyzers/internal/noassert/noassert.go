// Package noassert holds tests.admission.2 where a test has no route to an
// assertion at all.
package noassert

import (
	"go/ast"
	"go/types"
	"slices"

	"golang.org/x/tools/go/analysis"

	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/gotest"
)

// Analyzer reports a Test function that never reaches an assertion: it calls
// no failing method of a testing value (t.Error, t.Errorf, t.Fatal, t.Fatalf,
// t.Fail, t.FailNow) and hands nothing on that might: no testing value to a
// call or into a struct or other literal, and no function value that takes one.
// A subtest's body counts as the test's own. A tautological assertion is not
// read here.
var Analyzer = &analysis.Analyzer{
	Name: "noassert",
	Doc:  "reports a test with no route to an assertion (tests.admission.2)",
	Run:  run,
}

func run(pass *analysis.Pass) (any, error) {
	gotest.Tests(pass, func(fn *ast.FuncDecl) {
		if !reaches(pass, fn.Body) {
			pass.Reportf(fn.Name.Pos(), "%s has no route to an assertion, so it passes whatever the code does: "+
				"check the behaviour with t.Errorf or t.Fatalf, or hand t to a helper that does (tests.admission.2)", fn.Name.Name)
		}
	})
	return nil, nil
}

// reaches reports whether body calls a failing method of a testing value, or
// hands on what may: to a call, as a helper or a subtest takes it, or into a
// composite literal, as a harness holds it.
func reaches(pass *analysis.Pass, body *ast.BlockStmt) bool {
	info := pass.TypesInfo
	found := false
	ast.Inspect(body, func(n ast.Node) bool {
		if found {
			return false
		}
		switch n := n.(type) {
		case *ast.CallExpr:
			found = gotest.IsAssertion(info, n) ||
				slices.ContainsFunc(n.Args, func(a ast.Expr) bool { return handsOn(info, a) })
		case *ast.CompositeLit:
			found = slices.ContainsFunc(n.Elts, func(e ast.Expr) bool {
				if kv, ok := e.(*ast.KeyValueExpr); ok {
					e = kv.Value
				}
				return gotest.IsT(info.TypeOf(e))
			})
		}
		return !found
	})
	return found
}

// handsOn reports whether the argument a gives a call a route to an assertion:
// a testing value, or a function value that takes one, as a table's or a
// subtest's named function is. A function literal does not count: its body is
// read where it stands.
func handsOn(info *types.Info, a ast.Expr) bool {
	t := info.TypeOf(a)
	if gotest.IsT(t) {
		return true
	}
	if _, literal := ast.Unparen(a).(*ast.FuncLit); literal || t == nil {
		return false
	}
	sig, ok := t.Underlying().(*types.Signature)
	if !ok {
		return false
	}
	for i := range sig.Params().Len() {
		if gotest.IsT(sig.Params().At(i).Type()) {
			return true
		}
	}
	return false
}
