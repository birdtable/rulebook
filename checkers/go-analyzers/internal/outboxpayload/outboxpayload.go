// Package outboxpayload holds service.outbox.6: the outbox row is the event
// as the public contract defines it.
package outboxpayload

import (
	"go/ast"
	"go/types"

	"golang.org/x/tools/go/analysis"

	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/marker"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/spec"
)

const rule = "service.outbox.6"

// Analyzer reports a payload handed to a -write function that is a struct
// declared outside the -contract packages, or a struct with no name. A payload
// of any other type, such as any, []byte, json.RawMessage or a map, is not
// judged, and nor is a row's field or a slice of rows. Test files are not
// read.
var Analyzer = &analysis.Analyzer{
	Name: "outboxpayload",
	Doc:  "reports an outbox row that is not the contract's event (service.outbox.6)",
	Run:  run,
}

var write, contract string

func run(pass *analysis.Pass) (any, error) {
	if err := spec.Pair("outboxpayload.write", write, "outboxpayload.contract", contract); err != nil {
		return nil, err
	}
	calls, err := spec.Calls("outboxpayload.write", write)
	if err != nil {
		return nil, err
	}
	packages, err := spec.Items("outboxpayload.contract", contract)
	if err != nil || len(packages) == 0 {
		return nil, err
	}
	generated := spec.Set(packages)
	err = spec.Arguments(pass, calls, rule, func(arg ast.Expr) {
		t := types.Unalias(pass.TypesInfo.TypeOf(arg))
		if p, ok := t.(*types.Pointer); ok {
			t = types.Unalias(p.Elem())
		}
		switch n := t.(type) {
		case *types.Named:
			if _, ok := n.Underlying().(*types.Struct); !ok || n.Obj().Pkg() == nil || generated[spec.Path(n.Obj().Pkg())] {
				return
			}
		case *types.Struct:
		default:
			return
		}
		if !marker.Allowed(pass, arg.Pos(), rule) {
			pass.Reportf(arg.Pos(), "the outbox row is of type %s, not the contract's event: build the generated event type and write that (%s)",
				types.TypeString(t, types.RelativeTo(pass.Pkg)), rule)
		}
	})
	return nil, err
}

func init() {
	Analyzer.Flags.StringVar(&write, "write", "", "the outbox writes, import/path.Func:argument of the payload, comma separated")
	Analyzer.Flags.StringVar(&contract, "contract", "", "the generated contract packages, comma separated")
}
