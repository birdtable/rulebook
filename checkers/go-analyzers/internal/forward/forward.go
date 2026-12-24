// Package forward holds the pass-through count of go.style.3: a function or
// wrapper that only forwards a call.
package forward

import (
	"go/ast"
	"go/types"
	"strings"

	"golang.org/x/tools/go/analysis"

	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/gotest"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/marker"
)

const rule = "go.style.3"

// Analyzer reports, outside test files, each pass-through: a free function
// whose one statement calls a function of the same signature with its own
// parameters in order, and a type whose every method does so. A function that
// converts a type is not one: its signature differs from the call's.
// main, init and a function documented Deprecated are left out, and a seam (an
// adapter that imports what the core may not) stands when marked
// `//rulebook:allow go.style.3 <reason>`. Each is reported, so the findings
// are the package's list of them.
var Analyzer = &analysis.Analyzer{
	Name: "forward",
	Doc:  "reports a function or wrapper that only forwards a call (go.style.3)",
	Run:  run,
}

func run(pass *analysis.Pass) (any, error) {
	var wrappers []*types.TypeName // in the order their methods are met
	methods, forwarding := map[*types.TypeName]int{}, map[*types.TypeName]int{}
	for _, f := range pass.Files {
		if gotest.IsTestFile(pass, f) {
			continue
		}
		for _, d := range f.Decls {
			fn, ok := d.(*ast.FuncDecl)
			if !ok || fn.Body == nil {
				continue
			}
			callee := forwards(pass.TypesInfo, fn)
			if fn.Recv == nil {
				if callee != "" && !exempt(fn) && !marker.Allowed(pass, fn.Pos(), rule) {
					pass.Reportf(fn.Name.Pos(), "%s only forwards to %s, with the same parameters and results: "+
						"call %s where %s is called, or mark a seam //rulebook:allow %s <reason> (%s)",
						fn.Name.Name, callee, callee, fn.Name.Name, rule, rule)
				}
				continue
			}
			if tn := receiver(pass.TypesInfo, fn); tn != nil {
				if methods[tn] == 0 {
					wrappers = append(wrappers, tn)
				}
				methods[tn]++
				if callee != "" {
					forwarding[tn]++
				}
			}
		}
	}
	for _, tn := range wrappers {
		if forwarding[tn] == methods[tn] && !marker.Allowed(pass, tn.Pos(), rule) {
			pass.Reportf(tn.Pos(), "every method of %s (%d) only forwards a call of the same signature: "+
				"use what %s wraps where it is used, or mark a seam //rulebook:allow %s <reason> (%s)",
				tn.Name(), methods[tn], tn.Name(), rule, rule)
		}
	}
	return nil, nil
}

// forwards is the text of the call fn only forwards, or "".
func forwards(info *types.Info, fn *ast.FuncDecl) string {
	if len(fn.Body.List) != 1 {
		return ""
	}
	var call *ast.CallExpr
	switch s := fn.Body.List[0].(type) {
	case *ast.ReturnStmt:
		if len(s.Results) == 1 {
			call, _ = ast.Unparen(s.Results[0]).(*ast.CallExpr)
		}
	case *ast.ExprStmt:
		if fn.Type.Results == nil {
			call, _ = ast.Unparen(s.X).(*ast.CallExpr)
		}
	}
	self, _ := info.Defs[fn.Name].(*types.Func)
	callee := gotest.Callee(info, call)
	if call == nil || callee == nil || self == nil || callee == self || !sameShape(self.Signature(), callee.Signature()) {
		return ""
	}
	// A call with its types written out fixes them, as a fixed argument would.
	switch ast.Unparen(call.Fun).(type) {
	case *ast.IndexExpr, *ast.IndexListExpr:
		return ""
	}
	var params []*ast.Ident
	for _, field := range fn.Type.Params.List {
		params = append(params, field.Names...)
	}
	if len(params) != len(call.Args) || call.Ellipsis.IsValid() != self.Signature().Variadic() {
		return ""
	}
	for i, a := range call.Args {
		id, ok := a.(*ast.Ident)
		if !ok || params[i].Name == "_" || info.Uses[id] != info.Defs[params[i]] {
			return ""
		}
	}
	return types.ExprString(call.Fun)
}

// sameShape reports whether a and b take and return the same types.
func sameShape(a, b *types.Signature) bool {
	return a.Variadic() == b.Variadic() && types.Identical(a.Params(), b.Params()) && types.Identical(a.Results(), b.Results())
}

// receiver is the named type fn is a method of.
func receiver(info *types.Info, fn *ast.FuncDecl) *types.TypeName {
	t := info.TypeOf(fn.Recv.List[0].Type)
	if p, ok := t.(*types.Pointer); ok {
		t = p.Elem()
	}
	if n, ok := t.(*types.Named); ok {
		return n.Obj()
	}
	return nil
}

// exempt reports whether fn is main or init, or documented Deprecated.
func exempt(fn *ast.FuncDecl) bool {
	if fn.Name.Name == "main" || fn.Name.Name == "init" {
		return true
	}
	return fn.Doc != nil && strings.Contains(fn.Doc.Text(), "Deprecated:")
}
