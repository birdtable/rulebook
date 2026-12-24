// Package fixedfake holds one half of tests.doubles.4: a fake that returns a
// constant whatever it is asked.
package fixedfake

import (
	"errors"
	"go/ast"
	"go/constant"
	"go/types"
	"strings"

	"golang.org/x/tools/go/analysis"

	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/gotest"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/marker"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/spec"
)

const rule = "tests.doubles.4"

// Analyzer reports, in test files, each method of a type whose name starts
// with one of -fakes that takes an input besides a context, reads neither it
// nor its receiver, and returns a fixed value that is neither nil, an error
// nor zero. The name alone says that the type is a fake: the analyzer does not
// know whether it stands for a store.
var Analyzer = &analysis.Analyzer{
	Name: "fixedfake",
	Doc:  "reports a fake's method that returns a constant whatever it is asked (tests.doubles.4)",
	Run:  run,
}

var fakes string

func init() {
	Analyzer.Flags.StringVar(&fakes, "fakes", "fake,stub", "the beginnings of a fake type's name, comma separated, any case")
}

func run(pass *analysis.Pass) (any, error) {
	if fakes == "" {
		return nil, errors.New("-fixedfake.fakes is empty: no type would be a fake")
	}
	beginnings, err := spec.Items("fixedfake.fakes", fakes)
	if err != nil {
		return nil, err
	}
	for _, f := range pass.Files {
		if !gotest.IsTestFile(pass, f) {
			continue
		}
		for _, d := range f.Decls {
			fn, ok := d.(*ast.FuncDecl)
			if !ok || fn.Recv == nil || fn.Body == nil || len(fn.Body.List) != 1 {
				continue
			}
			ret, ok := fn.Body.List[0].(*ast.ReturnStmt)
			if !ok {
				continue
			}
			name := receiverName(fn)
			if !isFake(name, beginnings) || !takesInput(pass.TypesInfo, fn) || !answersFixed(pass.TypesInfo, ret) {
				continue
			}
			if !marker.Allowed(pass, fn.Pos(), rule) {
				pass.Reportf(fn.Name.Pos(), "%s.%s is a fake that returns a constant whatever it is asked: "+
					"answer from the rows the test seeded, and fail a call that was not seeded (%s)",
					name, fn.Name.Name, rule)
			}
		}
	}
	return nil, nil
}

func receiverName(fn *ast.FuncDecl) string {
	t := fn.Recv.List[0].Type
	if star, ok := t.(*ast.StarExpr); ok {
		t = star.X
	}
	switch x := t.(type) {
	case *ast.IndexExpr:
		t = x.X
	case *ast.IndexListExpr:
		t = x.X
	}
	if id, ok := t.(*ast.Ident); ok {
		return id.Name
	}
	return ""
}

func isFake(name string, beginnings []string) bool {
	for _, p := range beginnings {
		if strings.HasPrefix(strings.ToLower(name), strings.ToLower(p)) {
			return true
		}
	}
	return false
}

// takesInput reports a parameter besides a context. That the body is one
// return of fixed values is what shows that none is read.
func takesInput(info *types.Info, fn *ast.FuncDecl) bool {
	for _, p := range fn.Type.Params.List {
		if types.TypeString(info.TypeOf(p.Type), nil) != "context.Context" {
			return true
		}
	}
	return false
}

// answersFixed reports a return whose results are all fixed, one of them
// neither nil nor zero, and none of them an error that is not nil.
func answersFixed(info *types.Info, ret *ast.ReturnStmt) bool {
	errorType := types.Universe.Lookup("error").Type().Underlying().(*types.Interface)
	found := false
	for _, e := range ret.Results {
		tv := info.Types[e]
		if tv.IsNil() {
			continue
		}
		if tv.Type != nil && types.Implements(tv.Type, errorType) {
			return false
		}
		fixed, zero := value(info, e)
		if !fixed {
			return false
		}
		found = found || !zero
	}
	return found
}

// value reports whether e is the same on every call, and whether it is zero.
// An empty literal counts as zero.
func value(info *types.Info, e ast.Expr) (fixed, zero bool) {
	tv := info.Types[e]
	if tv.IsNil() {
		return true, true
	}
	if v := tv.Value; v != nil {
		switch v.Kind() {
		case constant.String:
			return true, constant.StringVal(v) == ""
		case constant.Bool:
			return true, !constant.BoolVal(v)
		default:
			return true, constant.Sign(v) == 0
		}
	}
	switch x := ast.Unparen(e).(type) {
	case *ast.UnaryExpr:
		if _, ok := ast.Unparen(x.X).(*ast.CompositeLit); ok {
			return value(info, x.X)
		}
	case *ast.CompositeLit:
		_, isMap := info.TypeOf(x).Underlying().(*types.Map)
		for _, el := range x.Elts {
			if kv, ok := el.(*ast.KeyValueExpr); ok {
				// A map's key may be the input.
				if isMap {
					if ok, _ := value(info, kv.Key); !ok {
						return false, false
					}
				}
				el = kv.Value
			}
			if ok, _ := value(info, el); !ok {
				return false, false
			}
		}
		return true, len(x.Elts) == 0
	}
	return false, false
}
