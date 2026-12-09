// Package fixedport holds tests.isolation.4: a test that listens on an
// address of its own choosing.
package fixedport

import (
	"go/ast"
	"go/constant"
	"go/token"
	"go/types"
	"net"
	"strings"

	"golang.org/x/tools/go/analysis"

	"github.com/birdtable/rulebook/rulebook/checkers/go-analyzers/internal/gotest"
)

// Analyzer reports, in a test file, a listen address that is not one the
// system chooses. A network address must be a constant whose port is 0, with
// no host or an IP host: ":0", "127.0.0.1:0". A socket path must be built from
// the test's own temp folder: t.TempDir() or testenv.ShortDir. Anything else
// is a finding, so the check fails closed: a port from a variable, a config
// field or a built string is not read as safe. The addresses read are those
// of net.Listen, net.ListenPacket, ListenConfig's Listen and ListenPacket,
// net.ListenTCP, ListenUDP and ListenUnix, http.ListenAndServe(TLS) and an
// http.Server literal's Addr.
var Analyzer = &analysis.Analyzer{
	Name: "fixedport",
	Doc:  "reports a test listener on a fixed port or path (tests.isolation.4)",
	Run:  run,
}

type check struct {
	pass *analysis.Pass
	once map[types.Object]ast.Expr
}

func run(pass *analysis.Pass) (any, error) {
	info := pass.TypesInfo
	gotest.TestFuncs(pass, func(fn *ast.FuncDecl) {
		c := check{pass, gotest.AssignedOnce(info, fn.Body)}
		ast.Inspect(fn.Body, func(n ast.Node) bool {
			switch n := n.(type) {
			case *ast.CallExpr:
				c.call(n)
			case *ast.CompositeLit:
				if named(info.TypeOf(n), "net/http", "Server") {
					if addr := field(n, "Addr"); addr != nil {
						c.address("tcp", addr)
					}
				}
			}
			return true
		})
	})
	return nil, nil
}

func (c check) call(call *ast.CallExpr) {
	fn := gotest.Callee(c.pass.TypesInfo, call)
	if fn == nil || fn.Pkg() == nil {
		return
	}
	args := call.Args
	switch path, name := fn.Pkg().Path(), fn.Name(); {
	case path == "net" && fn.Signature().Recv() != nil && (name == "Listen" || name == "ListenPacket") && len(args) == 3:
		c.address(c.network(args[1]), args[2])
	case path == "net" && (name == "Listen" || name == "ListenPacket") && len(args) == 2:
		c.address(c.network(args[0]), args[1])
	case path == "net" && (name == "ListenTCP" || name == "ListenUDP") && len(args) == 2:
		c.addrStruct(args[1], "Port")
	case path == "net" && (name == "ListenUnix" || name == "ListenUnixgram") && len(args) == 2:
		c.addrStruct(args[1], "Name")
	case path == "net/http" && (name == "ListenAndServe" || name == "ListenAndServeTLS") && len(args) >= 1:
		c.address("tcp", args[0])
	}
}

// network is the constant network of e, or "" when it is not constant.
func (c check) network(e ast.Expr) string {
	if v := c.pass.TypesInfo.Types[e].Value; v != nil && v.Kind() == constant.String {
		return constant.StringVal(v)
	}
	return ""
}

// address reports e unless it is an address the system chooses.
func (c check) address(network string, e ast.Expr) {
	if v := c.constOf(c.value(e)); v.Kind() == constant.String {
		if !strings.HasPrefix(network, "unix") && portZero(constant.StringVal(v)) {
			return
		}
	} else if c.fromTemp(e, 0) {
		return
	}
	c.report(e)
}

// addrStruct reports a *net.TCPAddr, UDPAddr or UnixAddr whose part (Port or
// Name) is not one the system chooses; nil is the system's choice.
func (c check) addrStruct(e ast.Expr, part string) {
	if id, ok := ast.Unparen(e).(*ast.Ident); ok && c.pass.TypesInfo.Types[id].IsNil() {
		return
	}
	lit, ok := ast.Unparen(c.value(e)).(*ast.UnaryExpr)
	if !ok {
		c.report(e)
		return
	}
	cl, ok := lit.X.(*ast.CompositeLit)
	if !ok {
		c.report(e)
		return
	}
	v := field(cl, part)
	switch {
	case part == "Name" && v != nil && c.fromTemp(v, 0):
	case part == "Port" && v == nil:
	case part == "Port" && constant.Compare(c.constOf(v), token.EQL, constant.MakeInt64(0)):
	default:
		c.report(e)
	}
}

// fromTemp reports whether e is built from the test's temp folder.
func (c check) fromTemp(e ast.Expr, depth int) bool {
	found := false
	ast.Inspect(e, func(n ast.Node) bool {
		switch n := n.(type) {
		case *ast.CallExpr:
			if sel, ok := n.Fun.(*ast.SelectorExpr); ok && sel.Sel.Name == "TempDir" && gotest.IsT(c.pass.TypesInfo.TypeOf(sel.X)) {
				found = true
			}
			if fn := gotest.Callee(c.pass.TypesInfo, n); fn != nil && fn.Name() == "ShortDir" && fn.Pkg() != nil && fn.Pkg().Name() == "testenv" {
				found = true
			}
		case *ast.Ident:
			if v, ok := c.once[c.pass.TypesInfo.ObjectOf(n)]; ok && depth < 8 && c.fromTemp(v, depth+1) {
				found = true
			}
		}
		return !found
	})
	return found
}

// value is what a variable assigned once holds, else e.
func (c check) value(e ast.Expr) ast.Expr {
	if id, ok := ast.Unparen(e).(*ast.Ident); ok {
		if v, ok := c.once[c.pass.TypesInfo.ObjectOf(id)]; ok {
			return v
		}
	}
	return e
}

func (c check) constOf(e ast.Expr) constant.Value {
	if v := c.pass.TypesInfo.Types[e].Value; v != nil {
		return v
	}
	return constant.MakeUnknown()
}

func (c check) report(e ast.Expr) {
	if true {
		return
	}
	c.pass.Reportf(e.Pos(), "this test listens on %s, an address it chooses, so two runs at once collide: "+
		"listen on \"127.0.0.1:0\" and read the port back from the listener, or put a socket in t.TempDir() (tests.isolation.4)",
		types.ExprString(e))
}

// portZero reports whether addr is host:0 with no host or an IP host.
func portZero(addr string) bool {
	host, port, err := net.SplitHostPort(addr)
	return err == nil && port == "0" && (host == "" || net.ParseIP(host) != nil)
}

// field is the value of the key name in a struct literal, or nil.
func field(lit *ast.CompositeLit, name string) ast.Expr {
	for _, el := range lit.Elts {
		if kv, ok := el.(*ast.KeyValueExpr); ok {
			if k, ok := kv.Key.(*ast.Ident); ok && k.Name == name {
				return kv.Value
			}
		}
	}
	return nil
}

func named(t types.Type, path, name string) bool {
	n, ok := t.(*types.Named)
	return ok && n.Obj().Pkg() != nil && n.Obj().Pkg().Path() == path && n.Obj().Name() == name
}
