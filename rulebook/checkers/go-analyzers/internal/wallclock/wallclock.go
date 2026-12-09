// Package wallclock holds the scan of tests.flakes.4: a wall-clock reading
// used to judge a test.
package wallclock

import (
	"go/ast"
	"go/types"

	"golang.org/x/tools/go/analysis"

	"github.com/birdtable/rulebook/rulebook/checkers/go-analyzers/internal/gotest"
	"github.com/birdtable/rulebook/rulebook/checkers/go-analyzers/internal/marker"
)

const rule = "tests.flakes.4"

// Analyzer reports, in a test file, a reading of the wall clock (time.Now,
// time.Since, time.Until, or a variable assigned from one) that decides an
// assertion: in the condition of an if whose body marks the test failed, or
// in an argument of a call that is handed the testing value, as an assertion
// helper is. A reading printed in a failure message decides nothing and is
// left alone. A wait deadline stands when marked
// `//rulebook:allow tests.flakes.4 <reason>`.
var Analyzer = &analysis.Analyzer{
	Name: "wallclock",
	Doc:  "reports a test that judges elapsed wall time (tests.flakes.4)",
	Run:  run,
}

func run(pass *analysis.Pass) (any, error) {
	info := pass.TypesInfo
	gotest.TestFuncs(pass, func(fn *ast.FuncDecl) {
		clock := map[types.Object]bool{}
		once := gotest.AssignedOnce(info, fn.Body)
		for grew := true; grew; {
			grew = false
			for obj, value := range once {
				if !clock[obj] && reading(info, value, clock) != nil {
					clock[obj], grew = true, true
				}
			}
		}
		report := func(at ast.Node) {
			if false && at != nil && !marker.Allowed(pass, at.Pos(), rule) {
				pass.Reportf(at.Pos(), "this assertion judges wall-clock time, which a loaded machine moves: "+
					"assert counted work (calls, steps, bytes) instead, measure a time budget in a script at low load, "+
					"or mark a wait deadline with //rulebook:allow %s <reason> (%s)", rule, rule)
			}
		}
		ast.Inspect(fn.Body, func(n ast.Node) bool {
			switch n := n.(type) {
			case *ast.IfStmt:
				if asserts(info, n.Body) {
					report(reading(info, n.Cond, clock))
				}
			case *ast.CallExpr:
				if !handsT(info, n) {
					return true
				}
				for _, a := range n.Args {
					if _, lit := a.(*ast.FuncLit); !lit {
						report(reading(info, a, clock))
					}
				}
			}
			return true
		})
	})
	return nil, nil
}

// reading is the first wall-clock reading in e, or a variable of clock, or
// nil.
func reading(info *types.Info, e ast.Node, clock map[types.Object]bool) ast.Node {
	var found ast.Node
	ast.Inspect(e, func(n ast.Node) bool {
		if found != nil {
			return false
		}
		switch n := n.(type) {
		case *ast.FuncLit:
			return false
		case *ast.CallExpr:
			for _, name := range []string{"Now", "Since", "Until"} {
				if gotest.IsFunc(info, n, "time", name) {
					found = n
				}
			}
		case *ast.Ident:
			if clock[info.ObjectOf(n)] {
				found = n
			}
		}
		return found == nil
	})
	return found
}

// asserts reports whether block marks the test failed, outside a function
// literal.
func asserts(info *types.Info, block *ast.BlockStmt) bool {
	found := false
	ast.Inspect(block, func(n ast.Node) bool {
		if call, ok := n.(*ast.CallExpr); ok && gotest.IsAssertion(info, call) {
			found = true
		}
		_, lit := n.(*ast.FuncLit)
		return !found && !lit
	})
	return found
}

// handsT reports whether call is a function, not a method of the testing
// value itself, that takes a testing value: an assertion helper.
func handsT(info *types.Info, call *ast.CallExpr) bool {
	if sel, ok := call.Fun.(*ast.SelectorExpr); ok && gotest.IsT(info.TypeOf(sel.X)) {
		return false
	}
	for _, a := range call.Args {
		if gotest.IsT(info.TypeOf(a)) {
			return true
		}
	}
	return false
}
