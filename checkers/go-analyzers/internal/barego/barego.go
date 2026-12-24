// Package barego holds one part of go.concurrency.2: a goroutine is started
// through an owner that can wait for it, never by a go statement of its own.
package barego

import (
	"go/ast"

	"golang.org/x/tools/go/analysis"

	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/gotest"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/marker"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/spec"
)

const rule = "go.concurrency.2"

// Analyzer reports a go statement outside the -owners packages. Whether the
// owner waits for the goroutine and stops it is not judged. Test files are not
// read.
var Analyzer = &analysis.Analyzer{
	Name: "barego",
	Doc:  "reports a goroutine started with no owner (go.concurrency.2)",
	Run:  run,
}

var owners string

func run(pass *analysis.Pass) (any, error) {
	packages, err := spec.Items("barego.owners", owners)
	if err != nil || spec.Set(packages)[spec.Path(pass.Pkg)] {
		return nil, err
	}
	for _, f := range pass.Files {
		if gotest.IsTestFile(pass, f) {
			continue
		}
		ast.Inspect(f, func(n ast.Node) bool {
			if g, ok := n.(*ast.GoStmt); ok && !marker.Allowed(pass, g.Pos(), rule) {
				pass.Reportf(g.Pos(), "nothing owns this goroutine: start it through an owner that waits for it and stops it, "+
					"such as sync.WaitGroup.Go or an error group (%s)", rule)
			}
			return true
		})
	}
	return nil, nil
}

func init() {
	Analyzer.Flags.StringVar(&owners, "owners", "", "the packages of the project's own owner helpers, comma separated")
}
