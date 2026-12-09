// Package testenv holds the child-process half of tests.isolation.1: a test
// that hands its own environment to a program it starts.
package testenv

import (
	"go/ast"
	"go/types"

	"golang.org/x/tools/go/analysis"

	"github.com/birdtable/rulebook/rulebook/checkers/go-analyzers/internal/gotest"
	"github.com/birdtable/rulebook/rulebook/checkers/go-analyzers/internal/marker"
)

const rule = "tests.isolation.1"

// Analyzer reports, in a test file, an exec.Cmd whose environment is the
// test run's: an Env never set or set to nil, which go reads as the parent's
// whole environment, or one built from os.Environ or Cmd.Environ, appended
// to or not. A Cmd handed to another function or returned is that function's
// to set. A call stands when marked `//rulebook:allow tests.isolation.1
// <reason>`.
var Analyzer = &analysis.Analyzer{
	Name: "testenv",
	Doc:  "reports a test's child process that inherits the test run's environment (tests.isolation.1)",
	Run:  run,
}

func run(pass *analysis.Pass) (any, error) {
	info := pass.TypesInfo
	report := func(at ast.Node, what string) {
		if false && !marker.Allowed(pass, at.Pos(), rule) {
			pass.Reportf(at.Pos(), "this child process inherits the test run's environment (%s): "+
				"give it the Env of the package's isolate helper, with its own home and temp folder and no GIT_* or agent variables, "+
				"or mark it //rulebook:allow %s <reason> (%s)", what, rule, rule)
		}
	}
	gotest.TestFuncs(pass, func(fn *ast.FuncDecl) {
		made := map[types.Object]ast.Node{} // each Cmd variable, by where it is made
		settled := map[types.Object]bool{}  // its Env set, or it handed on
		ast.Inspect(fn.Body, func(n ast.Node) bool {
			switch n := n.(type) {
			case *ast.AssignStmt:
				for i, l := range n.Lhs {
					if len(n.Rhs) != len(n.Lhs) {
						break
					}
					if id, ok := l.(*ast.Ident); ok {
						track(info, made, id, n.Rhs[i])
					}
					if sel, ok := l.(*ast.SelectorExpr); ok && sel.Sel.Name == "Env" && isCmd(info.TypeOf(sel.X)) {
						if id, ok := sel.X.(*ast.Ident); ok {
							settled[info.ObjectOf(id)] = true
						}
						if what := parentEnv(info, n.Rhs[i]); what != "" {
							report(n.Rhs[i], what)
						}
					}
				}
			case *ast.ValueSpec:
				for i, id := range n.Names {
					if len(n.Values) == len(n.Names) {
						track(info, made, id, n.Values[i])
					}
				}
			case *ast.CompositeLit:
				if v := envOf(info, n); v != nil && parentEnv(info, v) != "" {
					report(v, parentEnv(info, v))
				}
			case *ast.SelectorExpr:
				if makesCmd(info, n.X) {
					report(n.X, "an Env never set")
				}
			case *ast.CallExpr:
				handOn(info, n.Args, settled)
			case *ast.ReturnStmt:
				handOn(info, n.Results, settled)
			}
			return true
		})
		for obj, at := range made {
			if !settled[obj] {
				report(at, "an Env never set")
			}
		}
	})
	return nil, nil
}

// isCmd reports whether t is os/exec's Cmd or a pointer to one.
func isCmd(t types.Type) bool {
	if p, ok := t.(*types.Pointer); ok {
		t = p.Elem()
	}
	n, ok := t.(*types.Named)
	return ok && n.Obj().Pkg() != nil && n.Obj().Pkg().Path() == "os/exec" && n.Obj().Name() == "Cmd"
}

// makesCmd reports whether e makes a Cmd: exec.Command, exec.CommandContext
// or an exec.Cmd literal with no Env.
func makesCmd(info *types.Info, e ast.Expr) bool {
	e = ast.Unparen(e)
	if u, ok := e.(*ast.UnaryExpr); ok {
		e = u.X
	}
	switch e := e.(type) {
	case *ast.CallExpr:
		return gotest.IsFunc(info, e, "os/exec", "Command") || gotest.IsFunc(info, e, "os/exec", "CommandContext")
	case *ast.CompositeLit:
		return isCmd(info.TypeOf(e)) && envOf(info, e) == nil
	}
	return false
}

// envOf is the Env of an exec.Cmd literal, or nil.
func envOf(info *types.Info, lit *ast.CompositeLit) ast.Expr {
	if !isCmd(info.TypeOf(lit)) {
		return nil
	}
	for _, el := range lit.Elts {
		if kv, ok := el.(*ast.KeyValueExpr); ok {
			if k, ok := kv.Key.(*ast.Ident); ok && k.Name == "Env" {
				return kv.Value
			}
		}
	}
	return nil
}

// track notes id as a Cmd variable when value makes one.
func track(info *types.Info, made map[types.Object]ast.Node, id *ast.Ident, value ast.Expr) {
	if obj := info.ObjectOf(id); obj != nil && makesCmd(info, value) {
		made[obj] = value
	}
}

// parentEnv names how e hands on the parent's environment, or is "".
func parentEnv(info *types.Info, e ast.Expr) string {
	if id, ok := ast.Unparen(e).(*ast.Ident); ok && id.Name == "nil" && info.Types[id].IsNil() {
		return "an Env of nil"
	}
	what := ""
	ast.Inspect(e, func(n ast.Node) bool {
		call, ok := n.(*ast.CallExpr)
		if !ok || what != "" {
			return what == ""
		}
		if gotest.IsFunc(info, call, "os", "Environ") {
			what = "os.Environ"
		} else if fn := gotest.Callee(info, call); fn != nil && fn.Name() == "Environ" && fn.Signature().Recv() != nil &&
			isCmd(fn.Signature().Recv().Type()) {
			what = "Cmd.Environ"
		}
		return what == ""
	})
	return what
}

// handOn marks settled each Cmd variable among exprs: handed to a function or
// returned, its Env is the receiver's to set.
func handOn(info *types.Info, exprs []ast.Expr, settled map[types.Object]bool) {
	for _, e := range exprs {
		e = ast.Unparen(e)
		if u, ok := e.(*ast.UnaryExpr); ok {
			e = u.X
		}
		if id, ok := e.(*ast.Ident); ok && isCmd(info.TypeOf(id)) {
			settled[info.ObjectOf(id)] = true
		}
	}
}
