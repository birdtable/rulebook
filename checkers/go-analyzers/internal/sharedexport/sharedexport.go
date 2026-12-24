// Package sharedexport holds one part of arch.shared.15: the export a registry
// row names exists.
package sharedexport

import (
	"go/types"
	"strings"

	"golang.org/x/tools/go/analysis"

	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/gotest"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/marker"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/spec"
)

const rule = "arch.shared.15"

// Analyzer reports, at its package clause, a package that does not declare a
// name -exports lists for it. A package that is never built is not seen.
var Analyzer = &analysis.Analyzer{
	Name: "sharedexport",
	Doc:  "reports a registry row whose export does not exist (arch.shared.15)",
	Run:  run,
}

var exports string

func run(pass *analysis.Pass) (any, error) {
	rows, err := spec.Symbols("sharedexport.exports", exports, 1)
	if err != nil || strings.HasSuffix(pass.Pkg.Name(), "_test") {
		return nil, err
	}
	prefix := spec.Path(pass.Pkg) + "."
	for _, item := range rows {
		name, ok := strings.CutPrefix(item, prefix)
		if !ok || strings.Contains(name, "/") || declared(pass.Pkg, name) {
			continue
		}
		for _, f := range pass.Files {
			if gotest.IsTestFile(pass, f) {
				continue
			}
			if !marker.Allowed(pass, f.Package, rule) {
				pass.Reportf(f.Package, "the registry names %s, which this package does not declare: mend the row or the package "+
					"(a name declared only for another system or build tag is reported too, and is marked here) (%s)", item, rule)
			}
			break
		}
	}
	return nil, nil
}

// declared reports whether pkg declares name, which is Name or Type.Method.
func declared(pkg *types.Package, name string) bool {
	head, member, isMember := strings.Cut(name, ".")
	obj := pkg.Scope().Lookup(head)
	if obj == nil || !isMember {
		return obj != nil
	}
	found, _, _ := types.LookupFieldOrMethod(obj.Type(), true, pkg, member)
	return found != nil
}

func init() {
	Analyzer.Flags.StringVar(&exports, "exports", "", "the registry's exports, import/path.Name or import/path.Type.Method, comma separated")
}
