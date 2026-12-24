// Package reportfield holds arch.ports.19: data from a less-trusted peer
// reaches a decision only through the fields declared decidable.
package reportfield

import (
	"errors"
	"go/ast"
	"go/types"

	"golang.org/x/tools/go/analysis"

	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/gotest"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/marker"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/spec"
)

const rule = "arch.ports.19"

// Analyzer reports, in a package of -deciding, a field of a type in -reports
// that -decides does not list, read in the condition of an if or a for, a
// switch tag, a case or a map key. A value first copied to a variable, one
// compared in a return, one read through a struct that embeds the report, and
// a method called on the report are not seen. Test files are not read.
var Analyzer = &analysis.Analyzer{
	Name: "reportfield",
	Doc:  "reports a display-only field of a peer's report in a condition (arch.ports.19)",
	Run:  run,
}

var deciding, reports, decides string

func run(pass *analysis.Pass) (any, error) {
	if err := spec.Pair("reportfield.deciding", deciding, "reportfield.reports", reports); err != nil {
		return nil, err
	}
	if decides != "" && reports == "" {
		return nil, errors.New("-reportfield.decides is set without -reportfield.reports")
	}
	layer, err := spec.Items("reportfield.deciding", deciding)
	if err != nil {
		return nil, err
	}
	named, err := spec.Symbols("reportfield.reports", reports, 1)
	if err != nil {
		return nil, err
	}
	fields, err := spec.Symbols("reportfield.decides", decides, 2)
	if err != nil {
		return nil, err
	}
	reported, may := spec.Set(named), spec.Set(fields)
	if !spec.Set(layer)[spec.Path(pass.Pkg)] || len(reported) == 0 {
		return nil, nil
	}
	seen := map[ast.Node]bool{}
	read := func(e ast.Expr) {
		if e == nil {
			return
		}
		ast.Inspect(e, func(n ast.Node) bool {
			sel, ok := n.(*ast.SelectorExpr)
			if !ok || seen[sel] {
				return true
			}
			s := pass.TypesInfo.Selections[sel]
			if s == nil || s.Kind() != types.FieldVal {
				return true
			}
			typ := spec.Named(s.Recv())
			if !reported[typ] || may[typ+"."+sel.Sel.Name] {
				return true
			}
			seen[sel] = true
			if !marker.Allowed(pass, sel.Pos(), rule) {
				pass.Reportf(sel.Pos(), "%s of a peer's report is for display and is read in a decision: decide on a field declared decidable (%s)",
					sel.Sel.Name, rule)
			}
			return true
		})
	}
	for _, f := range pass.Files {
		if gotest.IsTestFile(pass, f) {
			continue
		}
		ast.Inspect(f, func(n ast.Node) bool {
			switch n := n.(type) {
			case *ast.IfStmt:
				read(n.Cond)
			case *ast.ForStmt:
				read(n.Cond)
			case *ast.SwitchStmt:
				read(n.Tag)
			case *ast.CaseClause:
				for _, e := range n.List {
					read(e)
				}
			case *ast.IndexExpr:
				if t := pass.TypesInfo.TypeOf(n.X); t != nil {
					if _, ok := t.Underlying().(*types.Map); ok {
						read(n.Index)
					}
				}
			case *ast.CompositeLit:
				if _, ok := pass.TypesInfo.TypeOf(n).Underlying().(*types.Map); ok {
					for _, el := range n.Elts {
						if kv, ok := el.(*ast.KeyValueExpr); ok {
							read(kv.Key)
						}
					}
				}
			}
			return true
		})
	}
	return nil, nil
}

func init() {
	Analyzer.Flags.StringVar(&deciding, "deciding", "", "the packages of the deciding layer, comma separated")
	Analyzer.Flags.StringVar(&reports, "reports", "", "the report types, import/path.Type, comma separated")
	Analyzer.Flags.StringVar(&decides, "decides", "", "the fields that may decide, import/path.Type.Field, comma separated")
}
