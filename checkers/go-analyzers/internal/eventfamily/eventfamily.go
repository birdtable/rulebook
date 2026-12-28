// Package eventfamily holds service.events.3: a service publishes only the
// event families it owns.
package eventfamily

import (
	"go/ast"
	"go/constant"
	"strings"

	"golang.org/x/tools/go/analysis"

	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/marker"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/spec"
)

const rule = "service.events.3"

// Analyzer reports a call of a -publish function whose event name is a
// constant of no family in -families. A family is matched up to a dot or the
// end. A name built at run time is not judged. Test files are not read.
var Analyzer = &analysis.Analyzer{
	Name: "eventfamily",
	Doc:  "reports an event published outside the families the service owns (service.events.3)",
	Run:  run,
}

var publish, families string

func run(pass *analysis.Pass) (any, error) {
	if err := spec.Pair("eventfamily.publish", publish, "eventfamily.families", families); err != nil {
		return nil, err
	}
	calls, err := spec.Calls("eventfamily.publish", publish)
	if err != nil {
		return nil, err
	}
	owned, err := spec.Items("eventfamily.families", families)
	if err != nil || len(owned) == 0 {
		return nil, err
	}
	err = spec.Arguments(pass, calls, rule, func(arg ast.Expr) {
		v := pass.TypesInfo.Types[arg].Value
		if v == nil || v.Kind() != constant.String {
			return
		}
		name := constant.StringVal(v)
		for _, f := range owned {
			if name == f || strings.HasPrefix(name, f+".") {
				return
			}
		}
		if !marker.Allowed(pass, arg.Pos(), rule) {
			pass.Reportf(arg.Pos(), "%q is of no event family this service owns: publish it from the service that owns it (%s)", name, rule)
		}
	})
	return nil, err
}

func init() {
	Analyzer.Flags.StringVar(&publish, "publish", "", "the publishing functions, import/path.Func#argument of the event name, comma separated")
	Analyzer.Flags.StringVar(&families, "families", "", "the event families this service owns, comma separated")
}
