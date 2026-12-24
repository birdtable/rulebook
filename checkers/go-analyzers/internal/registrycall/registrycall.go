// Package registrycall holds one part of arch.ports.16: only the entry point's
// files call the registry's Register.
package registrycall

import (
	"go/ast"
	"go/types"
	"strings"

	"golang.org/x/tools/go/analysis"

	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/gotest"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/spec"
)

const rule = "arch.ports.16"

// Analyzer reports a use of a -register function outside the entry point, a
// main package at cmd/<name>. A call and a function value are both a
// use. The package that declares the function and test files are not judged.
var Analyzer = &analysis.Analyzer{
	Name: "registrycall",
	Doc:  "reports a registration made outside the entry point (arch.ports.16)",
	Run:  run,
}

var register string

func run(pass *analysis.Pass) (any, error) {
	names, err := spec.Symbols("registrycall.register", register, 1)
	if err != nil || len(names) == 0 || entry(pass.Pkg) {
		return nil, err
	}
	registers := spec.Set(names)
	for _, f := range pass.Files {
		if gotest.IsTestFile(pass, f) {
			continue
		}
		ast.Inspect(f, func(n ast.Node) bool {
			id, ok := n.(*ast.Ident)
			if !ok {
				return true
			}
			if fn, ok := pass.TypesInfo.Uses[id].(*types.Func); ok && fn.Pkg() != nil &&
				spec.Path(fn.Pkg()) != spec.Path(pass.Pkg) && registers[spec.Func(fn)] {
				pass.Reportf(id.Pos(), "only the entry point registers: move this to cmd/<name> (%s)", rule)
			}
			return true
		})
	}
	return nil, nil
}

// entry reports whether pkg is a program's own package, a main at cmd/<name>.
func entry(pkg *types.Package) bool {
	parts := strings.Split(spec.Path(pkg), "/")
	return pkg.Name() == "main" && len(parts) >= 2 && parts[len(parts)-2] == "cmd"
}

func init() {
	Analyzer.Flags.StringVar(&register, "register", "", "the registries' registering functions, import/path.Func or import/path.Type.Method, comma separated")
}
