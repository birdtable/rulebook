// Package gotest is what the test analyzers share: which file is a test,
// which function is a test, and which call reports a failure.
package gotest

import (
	"go/ast"
	"go/types"
	"strings"

	"golang.org/x/tools/go/analysis"
)

// IsTestFile reports whether f is a _test.go file of the pass.
func IsTestFile(pass *analysis.Pass, f *ast.File) bool {
	return strings.HasSuffix(pass.Fset.File(f.Pos()).Name(), "_test.go")
}

// Tests calls each with every function of a test file whose name starts with
// Test and that takes one *testing.T, as go test runs it.
func Tests(pass *analysis.Pass, each func(fn *ast.FuncDecl)) {
	for _, f := range pass.Files {
		if !IsTestFile(pass, f) {
			continue
		}
		for _, d := range f.Decls {
			fn, ok := d.(*ast.FuncDecl)
			if !ok || fn.Recv != nil || fn.Body == nil || !strings.HasPrefix(fn.Name.Name, "Test") {
				continue
			}
			if p := fn.Type.Params.List; len(p) == 1 && len(p[0].Names) <= 1 && IsT(pass.TypesInfo.TypeOf(p[0].Type)) {
				each(fn)
			}
		}
	}
}

// IsT reports whether t is *testing.T, *testing.B, *testing.F or testing.TB:
// a value whose methods report a test's failure.
func IsT(t types.Type) bool {
	if t == nil {
		return false
	}
	if p, ok := t.(*types.Pointer); ok {
		t = p.Elem()
	}
	n, ok := t.(*types.Named)
	if !ok || n.Obj().Pkg() == nil || n.Obj().Pkg().Path() != "testing" {
		return false
	}
	switch n.Obj().Name() {
	case "T", "B", "F", "TB":
		return true
	}
	return false
}

// failing is each method of testing.TB that marks the test failed.
var failing = map[string]bool{"Error": true, "Errorf": true, "Fatal": true, "Fatalf": true, "Fail": true, "FailNow": true}

// IsAssertion reports whether call is a method of a testing value that marks
// the test failed: t.Error, t.Errorf, t.Fatal, t.Fatalf, t.Fail or t.FailNow.
func IsAssertion(info *types.Info, call *ast.CallExpr) bool {
	sel, ok := call.Fun.(*ast.SelectorExpr)
	return ok && failing[sel.Sel.Name] && IsT(info.TypeOf(sel.X))
}

// Callee is the function or method call names, or nil for no call, a
// builtin, a conversion or a function value.
func Callee(info *types.Info, call *ast.CallExpr) *types.Func {
	if call == nil {
		return nil
	}
	var id *ast.Ident
	called := ast.Unparen(call.Fun)
	// A generic function called with its types written out.
	switch ix := called.(type) {
	case *ast.IndexExpr:
		called = ast.Unparen(ix.X)
	case *ast.IndexListExpr:
		called = ast.Unparen(ix.X)
	}
	switch fun := called.(type) {
	case *ast.Ident:
		id = fun
	case *ast.SelectorExpr:
		id = fun.Sel
	default:
		return nil
	}
	fn, _ := info.Uses[id].(*types.Func)
	return fn
}

// IsFunc reports whether call calls the function name of the package path.
func IsFunc(info *types.Info, call *ast.CallExpr, path, name string) bool {
	fn := Callee(info, call)
	return fn != nil && fn.Pkg() != nil && fn.Pkg().Path() == path && fn.Name() == name &&
		fn.Signature().Recv() == nil
}

// TestFuncs calls each with every function with a body in a test file of the
// pass: the tests and their helpers.
func TestFuncs(pass *analysis.Pass, each func(fn *ast.FuncDecl)) {
	for _, f := range pass.Files {
		if !IsTestFile(pass, f) {
			continue
		}
		for _, d := range f.Decls {
			if fn, ok := d.(*ast.FuncDecl); ok && fn.Body != nil {
				each(fn)
			}
		}
	}
}

// Assigned maps each variable that body assigns, one value to one name, to
// every value it is given. A check that asks whether a variable may hold
// something reads them all, so a later assignment cannot hide an earlier one.
func Assigned(info *types.Info, body *ast.BlockStmt) map[types.Object][]ast.Expr {
	values := map[types.Object][]ast.Expr{}
	note := func(id *ast.Ident, value ast.Expr) {
		if obj := info.ObjectOf(id); obj != nil {
			values[obj] = append(values[obj], value)
		}
	}
	ast.Inspect(body, func(n ast.Node) bool {
		switch n := n.(type) {
		case *ast.AssignStmt:
			if len(n.Rhs) != len(n.Lhs) {
				return true
			}
			for i, l := range n.Lhs {
				if id, ok := l.(*ast.Ident); ok {
					note(id, n.Rhs[i])
				}
			}
		case *ast.ValueSpec:
			if len(n.Values) != len(n.Names) {
				return true
			}
			for i, id := range n.Names {
				note(id, n.Values[i])
			}
		}
		return true
	})
	return values
}

// AssignedOnce maps each variable that body assigns exactly once, one value
// to one name, to that value. A variable assigned more than once, or from a
// call of several results, is left out: its value at a later line is not
// known here.
func AssignedOnce(info *types.Info, body *ast.BlockStmt) map[types.Object]ast.Expr {
	count := map[types.Object]int{}
	from := map[types.Object]ast.Expr{}
	note := func(id *ast.Ident, value ast.Expr) {
		if obj := info.ObjectOf(id); obj != nil {
			count[obj]++
			if value != nil {
				from[obj] = value
			}
		}
	}
	ast.Inspect(body, func(n ast.Node) bool {
		switch n := n.(type) {
		case *ast.AssignStmt:
			for i, l := range n.Lhs {
				if id, ok := l.(*ast.Ident); ok {
					var value ast.Expr
					if len(n.Rhs) == len(n.Lhs) {
						value = n.Rhs[i]
					}
					note(id, value)
				}
			}
		case *ast.ValueSpec:
			for i, id := range n.Names {
				var value ast.Expr
				if len(n.Values) == len(n.Names) {
					value = n.Values[i]
				}
				note(id, value)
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
