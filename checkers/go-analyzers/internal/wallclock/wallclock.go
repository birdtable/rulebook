// Package wallclock holds the scan of tests.flakes.4: a wall-clock reading
// used to judge a test.
package wallclock

import (
	"go/ast"
	"go/token"
	"go/types"

	"golang.org/x/tools/go/analysis"

	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/gotest"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/marker"
)

const rule = "tests.flakes.4"

// Analyzer reports, in a test file, a reading of the wall clock (time.Now,
// time.Since, time.Until, or a variable assigned from one) that decides an
// assertion: in the condition of an if whose body marks the test failed, or
// in an argument of a call that is handed the testing value, as an assertion
// helper is. A reading printed in a failure message decides nothing and is
// left alone, and so is a time handed to a call as data: what that call gives
// back is no reading, unless it is a yes or no. A time.Time is data too where it
// is compared by Equal or handed to a helper or to a yes or no call outside
// package time: what is judged is a duration, a number or a yes or no made from
// a reading. Nothing compared by == or != is read, and nothing kept in a
// composite literal. A wait deadline stands when marked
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
			if at != nil && !marker.Allowed(pass, at.Pos(), rule) {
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
						report(judged(info, clock, a))
					}
				}
			}
			return true
		})
	})
	return nil, nil
}

// reading is the first wall-clock reading in e, or a variable of clock, or
// nil. A call's arguments are read only where passes says so, or where it
// answers yes or no.
func reading(info *types.Info, e ast.Node, clock map[types.Object]bool) ast.Node {
	var found ast.Node
	ast.Inspect(e, func(n ast.Node) bool {
		if found != nil {
			return false
		}
		switch n := n.(type) {
		case *ast.FuncLit, *ast.CompositeLit:
			return false
		case *ast.BinaryExpr:
			// Nobody judges elapsed time by sameness.
			if n.Op == token.EQL || n.Op == token.NEQ {
				return false
			}
		case *ast.CallExpr:
			for _, name := range []string{"Now", "Since", "Until"} {
				if gotest.IsFunc(info, n, "time", name) {
					found = n
				}
			}
			if found != nil {
				return false
			}
			if sel, ok := ast.Unparen(n.Fun).(*ast.SelectorExpr); ok && isEqual(info, n) {
				found = judged(info, clock, append([]ast.Expr{sel.X}, n.Args...)...)
				return false
			}
			if !passes(info, n) {
				found = reading(info, n.Fun, clock)
				if found == nil && yesOrNo(info, n) {
					found = judged(info, clock, n.Args...)
				}
				return false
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

// judged is the first reading in es, leaving out each that is a time.Time: a
// point in time compared for sameness or handed on is data.
func judged(info *types.Info, clock map[types.Object]bool, es ...ast.Expr) ast.Node {
	for _, e := range es {
		if isTime(info.TypeOf(e)) {
			continue
		}
		if found := reading(info, e, clock); found != nil {
			return found
		}
	}
	return nil
}

// isTime reports whether t is time.Time.
func isTime(t types.Type) bool {
	n, ok := t.(*types.Named)
	return ok && n.Obj().Pkg() != nil && n.Obj().Pkg().Path() == "time" && n.Obj().Name() == "Time"
}

// isEqual reports whether call calls time.Time's Equal.
func isEqual(info *types.Info, call *ast.CallExpr) bool {
	fn := gotest.Callee(info, call)
	return fn != nil && fn.Pkg() != nil && fn.Pkg().Path() == "time" && fn.Name() == "Equal" &&
		fn.Signature().Recv() != nil
}

// passes reports whether a reading among call's arguments is one of what call
// gives: in a conversion, a builtin and a call of package time. Any other call
// takes a time as data.
func passes(info *types.Info, call *ast.CallExpr) bool {
	if fun := info.Types[call.Fun]; fun.IsType() || fun.IsBuiltin() {
		return true
	}
	fn := gotest.Callee(info, call)
	return fn != nil && fn.Pkg() != nil && fn.Pkg().Path() == "time"
}

// yesOrNo reports whether call answers a yes or no, which judges what it is
// handed.
func yesOrNo(info *types.Info, call *ast.CallExpr) bool {
	t := info.TypeOf(call)
	if t == nil {
		return false
	}
	basic, ok := t.Underlying().(*types.Basic)
	return ok && basic.Info()&types.IsBoolean != 0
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
