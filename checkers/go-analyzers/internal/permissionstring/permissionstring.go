// Package permissionstring holds one part of service.outbound.1: no permission
// string is copied from local code.
package permissionstring

import (
	"go/ast"
	"go/types"

	"golang.org/x/tools/go/analysis"

	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/marker"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/spec"
)

const rule = "service.outbound.1"

// Analyzer reports a constant handed to a -checks function as the permission
// that is not a constant declared in a -registry package, however it is
// spelled. A variable is not judged, so neither is what a slice literal holds.
// Test files are not read.
var Analyzer = &analysis.Analyzer{
	Name: "permissionstring",
	Doc:  "reports a permission written by hand where the generated registry's constant belongs (service.outbound.1)",
	Run:  run,
}

var checks, registry string

func run(pass *analysis.Pass) (any, error) {
	if err := spec.Pair("permissionstring.checks", checks, "permissionstring.registry", registry); err != nil {
		return nil, err
	}
	calls, err := spec.Calls("permissionstring.checks", checks)
	if err != nil {
		return nil, err
	}
	packages, err := spec.Items("permissionstring.registry", registry)
	if err != nil || len(packages) == 0 {
		return nil, err
	}
	generated := spec.Set(packages)
	err = spec.Arguments(pass, calls, rule, func(arg ast.Expr) {
		if pass.TypesInfo.Types[arg].Value == nil {
			return
		}
		var id *ast.Ident
		switch e := converted(pass.TypesInfo, arg).(type) {
		case *ast.Ident:
			id = e
		case *ast.SelectorExpr:
			id = e.Sel
		}
		if id != nil {
			if c, ok := pass.TypesInfo.Uses[id].(*types.Const); ok && c.Pkg() != nil && generated[spec.Path(c.Pkg())] {
				return
			}
		}
		if !marker.Allowed(pass, arg.Pos(), rule) {
			pass.Reportf(arg.Pos(), "this permission is written by hand: name the generated registry's constant (%s)", rule)
		}
	})
	return nil, err
}

// converted is e without its parentheses and conversions.
func converted(info *types.Info, e ast.Expr) ast.Expr {
	for {
		e = ast.Unparen(e)
		call, ok := e.(*ast.CallExpr)
		if !ok || len(call.Args) != 1 || !info.Types[call.Fun].IsType() {
			return e
		}
		e = call.Args[0]
	}
}

func init() {
	Analyzer.Flags.StringVar(&checks, "checks", "", "the permission checks, import/path.Func#argument of the permission, comma separated")
	Analyzer.Flags.StringVar(&registry, "registry", "", "the generated registry packages, comma separated")
}
