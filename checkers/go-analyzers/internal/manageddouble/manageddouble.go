// Package manageddouble holds one half of tests.doubles.3: a test's own double
// of a dependency the project marks managed.
package manageddouble

import (
	"fmt"
	"go/ast"
	"go/types"
	"strings"

	"golang.org/x/tools/go/analysis"

	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/gotest"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/marker"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/spec"
)

const rule = "tests.doubles.3"

// Analyzer reports each type declared in a test file that meets an interface
// named by -managed, by its own methods or by embedding the interface. A type
// that gets one of the methods from an embedded concrete type wraps the real
// thing and is no double. With no -managed it reports nothing.
var Analyzer = &analysis.Analyzer{
	Name: "manageddouble",
	Doc:  "reports a test's double of a managed dependency (tests.doubles.3)",
	Run:  run,
}

var managed string

func init() {
	Analyzer.Flags.StringVar(&managed, "managed", "", "the interfaces of managed dependencies, import/path.Name, comma separated")
}

func run(pass *analysis.Pass) (any, error) {
	names, err := spec.Symbols("manageddouble.managed", managed, 1)
	if err != nil {
		return nil, err
	}
	wanted, err := interfaces(pass.Pkg, names)
	if err != nil {
		return nil, err
	}
	if len(wanted) == 0 {
		return nil, nil
	}
	for _, f := range pass.Files {
		if !gotest.IsTestFile(pass, f) {
			continue
		}
		ast.Inspect(f, func(n ast.Node) bool {
			decl, ok := n.(*ast.TypeSpec)
			if !ok {
				return true
			}
			tn, ok := pass.TypesInfo.Defs[decl.Name].(*types.TypeName)
			if !ok || tn.IsAlias() || types.IsInterface(tn.Type()) {
				return true
			}
			ptr := types.NewPointer(tn.Type())
			for _, w := range wanted {
				if types.Implements(ptr, w.iface) && !wraps(pass.Pkg, ptr, w.iface) && !marker.Allowed(pass, decl.Pos(), rule) {
					pass.Reportf(decl.Name.Pos(), "%s is a double of %s, a managed dependency: run the real one (%s)",
						tn.Name(), w.name, rule)
				}
			}
			return true
		})
	}
	return nil, nil
}

type named struct {
	name  string
	iface *types.Interface
}

// interfaces finds each name of -managed in pkg or in what it imports, at any
// depth. A name of anything but an interface with a method is an error: a type
// that is none has no double, and one with no method is met by every type.
func interfaces(pkg *types.Package, names []string) ([]named, error) {
	all := map[string]*types.Package{}
	var walk func(p *types.Package)
	walk = func(p *types.Package) {
		// A package compiled for its test may be named "p [p.test]".
		path, _, _ := strings.Cut(p.Path(), " [")
		if all[path] != nil {
			return
		}
		all[path] = p
		for _, imp := range p.Imports() {
			walk(imp)
		}
	}
	walk(pkg)
	var out []named
	for _, name := range names {
		i := strings.LastIndex(name, ".")
		if all[name[:i]] == nil {
			continue
		}
		obj := all[name[:i]].Scope().Lookup(name[i+1:])
		if obj == nil {
			continue
		}
		iface, ok := obj.Type().Underlying().(*types.Interface)
		if !ok || iface.NumMethods() == 0 {
			return nil, fmt.Errorf("manageddouble.managed: %s is no interface with a method", name)
		}
		out = append(out, named{name, iface})
	}
	return out, nil
}

// wraps reports whether one of iface's methods comes to t from an embedded
// concrete type that meets the whole of iface itself.
func wraps(pkg *types.Package, t types.Type, iface *types.Interface) bool {
	for i := range iface.NumMethods() {
		_, index, _ := types.LookupFieldOrMethod(t, false, pkg, iface.Method(i).Name())
		if len(index) < 2 {
			continue
		}
		s, ok := t.(*types.Pointer).Elem().Underlying().(*types.Struct)
		if !ok {
			continue
		}
		ft := s.Field(index[0]).Type()
		if !types.IsInterface(ft) && (types.Implements(ft, iface) || types.Implements(types.NewPointer(ft), iface)) {
			return true
		}
	}
	return false
}
