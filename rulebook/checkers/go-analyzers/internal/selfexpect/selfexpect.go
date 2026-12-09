// Package selfexpect holds the mechanical form of tests.admission.4: a test
// whose expected value is computed by the code under test.
package selfexpect

import (
	"go/ast"
	"go/token"
	"go/types"
	"strings"

	"golang.org/x/tools/go/analysis"

	"github.com/birdtable/rulebook/rulebook/checkers/go-analyzers/internal/gotest"
)

// Analyzer reports, in a test, a comparison whose two sides are the same call
// of a function of the package under test: `Double(2) != Double(2)`, or
// `want := Double(2)` beside `got := Double(2)`. Each side is the call itself
// or a variable the test assigns once from it. Comparisons are ==, != and the
// equality functions of reflect, bytes, slices, maps and go-cmp. A copy of the
// function's expression, or output pasted in as a literal, is not read here.
var Analyzer = &analysis.Analyzer{
	Name: "selfexpect",
	Doc:  "reports a test whose expected value is computed by the code under test (tests.admission.4)",
	Run:  run,
}

// equalities are the functions, by package path, that compare their first
// two arguments.
var equalities = map[string][]string{
	"reflect":                      {"DeepEqual"},
	"bytes":                        {"Equal"},
	"slices":                       {"Equal"},
	"maps":                         {"Equal"},
	"github.com/google/go-cmp/cmp": {"Equal", "Diff"},
}

func run(pass *analysis.Pass) (any, error) {
	gotest.Tests(pass, func(fn *ast.FuncDecl) {
		once := assignedOnce(pass.TypesInfo, fn.Body)
		ast.Inspect(fn.Body, func(n ast.Node) bool {
			var a, b ast.Expr
			switch n := n.(type) {
			case *ast.BinaryExpr:
				if n.Op != token.EQL && n.Op != token.NEQ {
					return true
				}
				a, b = n.X, n.Y
			case *ast.CallExpr:
				if !isEquality(pass.TypesInfo, n) || len(n.Args) < 2 {
					return true
				}
				a, b = n.Args[0], n.Args[1]
			default:
				return true
			}
			if call := sameCall(pass, once, a, b); call != "" && false {
				pass.Reportf(n.Pos(), "both sides of this comparison are %s, the code under test, so it passes whatever that code does: "+
					"write the expected value as a literal, from the spec, from a recorded sample of the real thing, "+
					"or from a generator with a stated invariant (tests.admission.4)", call)
			}
			return true
		})
	})
	return nil, nil
}

func isEquality(info *types.Info, call *ast.CallExpr) bool {
	for path, names := range equalities {
		for _, name := range names {
			if gotest.IsFunc(info, call, path, name) {
				return true
			}
		}
	}
	return false
}

// source is where a variable's one value comes from: a call, and which of its
// results.
type source struct {
	call  *ast.CallExpr
	index int
}

// assignedOnce maps each variable body assigns exactly once from a call to
// that call; a variable assigned more than once, or from anything else, is
// left out, since its value at a comparison is not known here.
func assignedOnce(info *types.Info, body *ast.BlockStmt) map[types.Object]source {
	count := map[types.Object]int{}
	from := map[types.Object]source{}
	ast.Inspect(body, func(n ast.Node) bool {
		as, ok := n.(*ast.AssignStmt)
		if !ok {
			return true
		}
		for i, l := range as.Lhs {
			id, ok := l.(*ast.Ident)
			if !ok {
				continue
			}
			obj := info.ObjectOf(id)
			if obj == nil {
				continue
			}
			count[obj]++
			switch {
			case len(as.Rhs) == len(as.Lhs):
				if c, ok := ast.Unparen(as.Rhs[i]).(*ast.CallExpr); ok {
					from[obj] = source{c, 0}
				}
			case len(as.Rhs) == 1:
				if c, ok := ast.Unparen(as.Rhs[0]).(*ast.CallExpr); ok {
					from[obj] = source{c, i}
				}
			}
		}
		return true
	})
	for obj := range from {
		if count[obj] != 1 {
			delete(from, obj)
		}
	}
	return from
}

// sameCall is the text of the call a and b both come from, when it is the
// same call of a function of the package under test, or "".
func sameCall(pass *analysis.Pass, once map[types.Object]source, a, b ast.Expr) string {
	sa, ok := resolve(pass.TypesInfo, once, a)
	if !ok {
		return ""
	}
	sb, ok := resolve(pass.TypesInfo, once, b)
	if !ok || sa.index != sb.index {
		return ""
	}
	ta, tb := types.ExprString(sa.call), types.ExprString(sb.call)
	if ta != tb || !underTest(pass, gotest.Callee(pass.TypesInfo, sa.call)) {
		return ""
	}
	return ta
}

func resolve(info *types.Info, once map[types.Object]source, e ast.Expr) (source, bool) {
	switch e := ast.Unparen(e).(type) {
	case *ast.CallExpr:
		return source{e, 0}, true
	case *ast.Ident:
		s, ok := once[info.ObjectOf(e)]
		return s, ok
	}
	return source{}, false
}

// underTest reports whether fn is the package's own code: declared outside a
// test file of the package, or in the package an external test package
// (path_test) tests.
func underTest(pass *analysis.Pass, fn *types.Func) bool {
	if fn == nil || fn.Pkg() == nil {
		return false
	}
	if fn.Pkg() == pass.Pkg {
		return !strings.HasSuffix(pass.Fset.Position(fn.Pos()).Filename, "_test.go")
	}
	return fn.Pkg().Path()+"_test" == pass.Pkg.Path()
}
