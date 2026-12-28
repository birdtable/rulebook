package spec

import (
	"fmt"
	"go/ast"
	"go/types"

	"golang.org/x/tools/go/analysis"

	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/gotest"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/marker"
)

// Arguments calls each with the argument, at its position, of every call in
// the pass of a function in calls, and where that position is the variadic
// parameter with every argument from there on. Test files are not read. A
// position past a function's parameters is an error. A call whose arguments are
// one call of several values is reported as not judged under rule; with no rule
// it is left to the caller.
func Arguments(pass *analysis.Pass, calls map[string]int, rule string, each func(arg ast.Expr)) error {
	var bad error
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
			if !ok {
				return true
			}
			sig := fn.Signature()
			if !sig.Variadic() && at > sig.Params().Len() {
				bad = fmt.Errorf("%s has %d parameters, and its flag names argument %d", Func(fn), sig.Params().Len(), at)
				return true
			}
			if len(call.Args) == 1 {
				if _, several := pass.TypesInfo.TypeOf(call.Args[0]).(*types.Tuple); several {
					if rule != "" && !marker.Allowed(pass, call.Pos(), rule) {
						pass.Reportf(call.Pos(), "not judged: the arguments of %s come from one call of several values: pass them one by one (%s)", Func(fn), rule)
					}
					return true
				}
			}
			if at > len(call.Args) {
				return true
			}
			end := at
			if sig.Variadic() && at == sig.Params().Len() {
				end = len(call.Args)
			}
			for _, arg := range call.Args[at-1 : end] {
				each(arg)
			}
			return true
		})
	}
	return bad
}
