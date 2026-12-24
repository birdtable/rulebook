package spec

import (
	"go/ast"

	"golang.org/x/tools/go/analysis"

	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/gotest"
)

// Arguments calls each with the argument, at its position, of every call in
// the pass of a function in calls, and where that position is the variadic
// parameter with every argument from there on. Test files are not read.
func Arguments(pass *analysis.Pass, calls map[string]int, each func(arg ast.Expr)) {
	for _, f := range pass.Files {
		if gotest.IsTestFile(pass, f) {
			continue
		}
		ast.Inspect(f, func(n ast.Node) bool {
			call, ok := n.(*ast.CallExpr)
			if !ok {
				return true
			}
			fn := gotest.Callee(pass.TypesInfo, call)
			at, ok := calls[Func(fn)]
			if !ok || at > len(call.Args) {
				return true
			}
			end := at
			if sig := fn.Signature(); sig.Variadic() && at == sig.Params().Len() {
				end = len(call.Args)
			}
			for _, arg := range call.Args[at-1 : end] {
				each(arg)
			}
			return true
		})
	}
}
