// Package promptflag holds cli.environment.14: every interactive question
// names, in code, the flag or argument that answers it.
package promptflag

import (
	"go/ast"
	"go/constant"
	"go/types"
	"strings"

	"golang.org/x/tools/go/analysis"

	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/gotest"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/marker"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/spec"
)

const rule = "cli.environment.14"

// Analyzer reports a -prompts call that leaves out its answering flag or whose
// flag is not a constant with text in it, and any other read of the terminal: os.Stdin, fmt's Scan, Scanf
// and Scanln, and x/term's ReadPassword. The packages that declare the prompts and
// test files are not judged.
var Analyzer = &analysis.Analyzer{
	Name: "promptflag",
	Doc:  "reports a question that names no flag, and a terminal read past the prompt (cli.environment.14)",
	Run:  run,
}

var prompts string

var reads = map[string]bool{
	"fmt.Scan":                       true,
	"fmt.Scanf":                      true,
	"fmt.Scanln":                     true,
	"golang.org/x/term.ReadPassword": true,
}

func run(pass *analysis.Pass) (any, error) {
	calls, err := spec.Calls("promptflag.prompts", prompts)
	if err != nil || len(calls) == 0 {
		return nil, err
	}
	for name := range calls {
		if declaredBy(name, spec.Path(pass.Pkg)) {
			return nil, nil
		}
	}
	err = spec.Arguments(pass, calls, "", func(arg ast.Expr) {
		v := pass.TypesInfo.Types[arg].Value
		if v != nil && v.Kind() == constant.String && constant.StringVal(v) != "" {
			return
		}
		report(pass, arg, "name the flag or argument that answers this question, as a constant")
	})
	if err != nil {
		return nil, err
	}
	for _, f := range pass.Files {
		if gotest.IsTestFile(pass, f) {
			continue
		}
		ast.Inspect(f, func(n ast.Node) bool {
			switch n := n.(type) {
			case *ast.CallExpr:
				if at, ok := calls[spec.Func(gotest.Callee(pass.TypesInfo, n))]; ok && (at > len(n.Args) || spread(pass, n)) {
					report(pass, n, "name the flag or argument that answers this question, as a constant")
				}
			case *ast.SelectorExpr:
				// Fd and Stat ask whether anybody is there, and read nothing.
				if (n.Sel.Name == "Fd" || n.Sel.Name == "Stat") && stdin(pass, n.X) {
					return false
				}
			}
			id, ok := n.(*ast.Ident)
			if !ok {
				return true
			}
			switch obj := pass.TypesInfo.Uses[id].(type) {
			case *types.Func:
				if reads[spec.Func(obj)] {
					report(pass, id, "ask through the prompt, which names the flag that answers")
				}
			case *types.Var:
				if isStdin(obj) {
					report(pass, id, "ask through the prompt, which names the flag that answers")
				}
			}
			return true
		})
	}
	return nil, nil
}

// spread reports whether the call's arguments are the values of one call, so that none of them is written.
func spread(pass *analysis.Pass, call *ast.CallExpr) bool {
	if len(call.Args) != 1 {
		return false
	}
	values, ok := pass.TypesInfo.TypeOf(call.Args[0]).(*types.Tuple)
	return ok && values.Len() > 1
}

func isStdin(obj types.Object) bool {
	v, ok := obj.(*types.Var)
	return ok && v.Pkg() != nil && v.Pkg().Path() == "os" && v.Name() == "Stdin"
}

// stdin reports whether e is os.Stdin.
func stdin(pass *analysis.Pass, e ast.Expr) bool {
	sel, ok := ast.Unparen(e).(*ast.SelectorExpr)
	return ok && isStdin(pass.TypesInfo.Uses[sel.Sel])
}

// declaredBy reports whether name, path.Func or path.Type.Method, is path's.
func declaredBy(name, path string) bool {
	rest, ok := strings.CutPrefix(name, path+".")
	return ok && !strings.Contains(rest, "/")
}

func report(pass *analysis.Pass, at ast.Node, what string) {
	if !marker.Allowed(pass, at.Pos(), rule) {
		pass.Reportf(at.Pos(), "%s (%s)", what, rule)
	}
}

func init() {
	Analyzer.Flags.StringVar(&prompts, "prompts", "", "the prompt functions, import/path.Func#argument of the answering flag, comma separated")
}
