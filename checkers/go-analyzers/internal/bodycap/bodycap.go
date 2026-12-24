// Package bodycap holds the request body cap of daemon.resilience.1: a server
// reads no request body without a cap.
package bodycap

import (
	"cmp"
	"go/ast"
	"go/token"
	"go/types"
	"slices"

	"golang.org/x/tools/go/analysis"

	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/gotest"
)

// Analyzer reports a call that serves HTTP where a handler of the package, or
// of an import of its module, reads its request body with no cap of its own, and
// neither sets a cap once for every handler. The report is at the server, since
// a cap set once belongs there.
var Analyzer = &analysis.Analyzer{
	Name:      "bodycap",
	Doc:       "reports a server that reads a request body with no cap (daemon.resilience.1)",
	Run:       run,
	FactTypes: []analysis.Fact{new(bodies)},
}

// bodies is what a package and its imports do with request bodies.
type bodies struct {
	// Module is the module of the package: another module's handlers are not
	// known to be served, nor its middleware to be used.
	Module string
	// Open names a package with a handler that reads a body uncapped, "" for none.
	Open string
	// Once says a cap is set for every handler behind it.
	Once bool
}

func (*bodies) AFact() {}

func (b *bodies) String() string {
	s := "open=" + b.Open
	if b.Once {
		s += " capped-once"
	}
	return s
}

// serving are the calls of net/http that serve.
var serving = []string{
	"net/http.ListenAndServe", "net/http.ListenAndServeTLS", "net/http.Serve", "net/http.ServeTLS",
	"(*net/http.Server).ListenAndServe", "(*net/http.Server).ListenAndServeTLS",
	"(*net/http.Server).Serve", "(*net/http.Server).ServeTLS",
}

// parsers are the methods of a request that read a multipart body, whose size
// they do not bound.
var parsers = []string{
	"(*net/http.Request).ParseMultipartForm", "(*net/http.Request).FormValue",
	"(*net/http.Request).PostFormValue", "(*net/http.Request).FormFile",
	"(*net/http.Request).MultipartReader",
}

func run(pass *analysis.Pass) (any, error) {
	var all bodies
	if pass.Module != nil {
		all.Module = pass.Module.Path
	}
	for _, p := range pass.Pkg.Imports() {
		var dep bodies
		if pass.ImportPackageFact(p, &dep) && dep.Module == all.Module {
			all.Once = all.Once || dep.Once
			all.Open = cmp.Or(all.Open, dep.Open)
		}
	}
	var serves []token.Pos
	for _, f := range pass.Files {
		if gotest.IsTestFile(pass, f) {
			continue
		}
		ast.Inspect(f, func(n ast.Node) bool {
			switch n := n.(type) {
			case *ast.Ident:
				// a use, so that a method value handed on to be run counts too
				if fn, ok := pass.TypesInfo.Uses[n].(*types.Func); ok && slices.Contains(serving, fn.FullName()) {
					serves = append(serves, n.Pos())
				}
			case *ast.CallExpr:
				all.Once = all.Once || callee(pass, n) == "net/http.MaxBytesHandler"
			case *ast.FuncDecl:
				if n.Body != nil {
					handler(pass, n.Type, n.Body, &all)
				}
			case *ast.FuncLit:
				handler(pass, n.Type, n.Body, &all)
			}
			return true
		})
	}
	if all.Open != "" || all.Once {
		pass.ExportPackageFact(&all)
	}
	if all.Open != "" && !all.Once {
		for _, at := range serves {
			pass.Reportf(at, "daemon.resilience.1: a handler of package %s reads a request body with no cap: "+
				"wrap the server's handler in http.MaxBytesHandler, or set http.MaxBytesReader before the body is read", all.Open)
		}
	}
	return nil, nil
}

func callee(pass *analysis.Pass, call *ast.CallExpr) string {
	if fn := gotest.Callee(pass.TypesInfo, call); fn != nil {
		return fn.FullName()
	}
	return ""
}

// handler adds to all what the function of typ and body does, where it takes a
// response writer and a request. A function that takes a request alone may be
// about to send it, so it is no handler. A handler that sets a cap and passes
// the request on is a cap set once; one that reads its body with no cap of its
// own leaves the package open.
func handler(pass *analysis.Pass, typ *ast.FuncType, body *ast.BlockStmt, all *bodies) {
	var writer bool
	var requests []types.Object
	for _, field := range typ.Params.List {
		switch types.TypeString(pass.TypesInfo.TypeOf(field.Type), nil) {
		case "net/http.ResponseWriter":
			writer = true
		case "*net/http.Request":
			for _, name := range field.Names {
				requests = append(requests, pass.TypesInfo.Defs[name])
			}
		}
	}
	if !writer || len(requests) == 0 {
		return
	}
	own := func(e ast.Expr) bool {
		id, ok := ast.Unparen(e).(*ast.Ident)
		return ok && slices.Contains(requests, pass.TypesInfo.Uses[id])
	}
	isBody := func(e ast.Expr) bool {
		s, ok := ast.Unparen(e).(*ast.SelectorExpr)
		return ok && s.Sel.Name == "Body" && own(s.X)
	}
	var capped, forEach, passes, reads bool
	// notReads are the places r.Body stands without its bytes being read
	notReads := map[ast.Expr]bool{}
	ast.Inspect(body, func(n ast.Node) bool {
		switch n := n.(type) {
		case *ast.BinaryExpr:
			notReads[n.X], notReads[n.Y] = true, true
		case *ast.AssignStmt:
			for _, l := range n.Lhs {
				notReads[l] = true
			}
		case *ast.SelectorExpr:
			if n.Sel.Name == "Close" {
				notReads[n.X] = true
			}
			if isBody(n) && !notReads[n] {
				reads = true
			}
		case *ast.CallExpr:
			switch name := callee(pass, n); {
			case name == "net/http.MaxBytesReader" || name == "io.LimitReader":
				for _, a := range n.Args {
					if isBody(a) {
						capped, notReads[a] = true, true
						forEach = forEach || name == "net/http.MaxBytesReader"
					}
				}
			case slices.Contains(parsers, name):
				s, ok := ast.Unparen(n.Fun).(*ast.SelectorExpr)
				reads = reads || ok && own(s.X)
			}
			passes = passes || passesOn(pass, n)
		}
		return true
	})
	if forEach && passes {
		all.Once = true
	}
	if reads && !capped {
		all.Open = cmp.Or(all.Open, pass.Pkg.Path())
	}
}

// passesOn says whether call hands a response writer and a request to a handler
// it was given: ServeHTTP, or a call of a value of a handler's signature. A call
// of a declared function is the handler's own helper, and a conversion calls
// nothing.
func passesOn(pass *analysis.Pass, call *ast.CallExpr) bool {
	if pass.TypesInfo.Types[call.Fun].IsType() {
		return false
	}
	if fn := gotest.Callee(pass.TypesInfo, call); fn != nil && fn.Name() != "ServeHTTP" {
		return false
	}
	sig, ok := pass.TypesInfo.TypeOf(call.Fun).Underlying().(*types.Signature)
	if !ok || sig.Params().Len() != 2 {
		return false
	}
	return types.TypeString(sig.Params().At(0).Type(), nil) == "net/http.ResponseWriter" &&
		types.TypeString(sig.Params().At(1).Type(), nil) == "*net/http.Request"
}
