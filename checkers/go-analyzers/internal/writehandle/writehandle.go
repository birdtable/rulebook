// Package writehandle holds one part of arch.ports.14: only the executor and
// the store adapters take the write handle.
package writehandle

import (
	"go/ast"
	"go/types"

	"golang.org/x/tools/go/analysis"

	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/gotest"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/marker"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/spec"
)

const rule = "arch.ports.14"

// Analyzer reports a use of a -handle name, a function that opens storage for
// writing, the handle's type or a package variable that holds one, in a package -writers does not list. The
// package that declares the name and test files are not judged.
var Analyzer = &analysis.Analyzer{
	Name: "writehandle",
	Doc:  "reports the write handle taken outside the executor and the store adapters (arch.ports.14)",
	Run:  run,
}

var handle, writers string

func run(pass *analysis.Pass) (any, error) {
	if err := spec.Pair("writehandle.handle", handle, "writehandle.writers", writers); err != nil {
		return nil, err
	}
	names, err := spec.Symbols("writehandle.handle", handle, 1)
	if err != nil || len(names) == 0 {
		return nil, err
	}
	allowed, err := spec.Items("writehandle.writers", writers)
	if err != nil || spec.Set(allowed)[spec.Path(pass.Pkg)] {
		return nil, err
	}
	held := spec.Set(names)
	for _, f := range pass.Files {
		if gotest.IsTestFile(pass, f) {
			continue
		}
		ast.Inspect(f, func(n ast.Node) bool {
			id, ok := n.(*ast.Ident)
			if !ok {
				return true
			}
			obj := pass.TypesInfo.Uses[id]
			if obj == nil || obj.Pkg() == nil || spec.Path(obj.Pkg()) == spec.Path(pass.Pkg) {
				return true
			}
			var name string
			switch obj := obj.(type) {
			case *types.Func:
				name = spec.Func(obj)
			case *types.TypeName:
				name = spec.Path(obj.Pkg()) + "." + obj.Name()
			case *types.Var:
				if obj.Parent() == obj.Pkg().Scope() {
					name = spec.Path(obj.Pkg()) + "." + obj.Name()
				}
			}
			if held[name] && !marker.Allowed(pass, id.Pos(), rule) {
				pass.Reportf(id.Pos(), "only the executor and the store adapters write: send this write through the executor (%s)", rule)
			}
			return true
		})
	}
	return nil, nil
}

func init() {
	Analyzer.Flags.StringVar(&handle, "handle", "", "what opens storage for writing and the write handle's type, import/path.Name or import/path.Type.Method, comma separated")
	Analyzer.Flags.StringVar(&writers, "writers", "", "the executor's and the store adapters' packages, comma separated")
}
