// Package moveflush holds store.state-files.4: a move of user data flushes the
// copy and its folder before it removes the source.
package moveflush

import (
	"go/ast"
	"go/token"
	"go/types"

	"golang.org/x/tools/go/analysis"

	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/gotest"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/marker"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/spec"
)

const rule = "store.state-files.4"

// Analyzer reports the removal of a path that was read and copied from, with
// no Sync of the written file and of a folder between the copy and the
// removal. It reads one function, or one function literal, and what it calls
// in its own package, in source order, with deferred calls at the end. A file that os.Open gave is
// taken for a folder. Test files are not read.
var Analyzer = &analysis.Analyzer{
	Name: "moveflush",
	Doc:  "reports a source removed before its copy and the copy's folder are flushed (store.state-files.4)",
	Run:  run,
}

var copies = map[string]bool{
	"io.Copy":             true,
	"io.CopyBuffer":       true,
	"io.CopyN":            true,
	"os.CopyFS":           true,
	"os.WriteFile":        true,
	"os.File.ReadFrom":    true,
	"os.File.Write":       true,
	"os.File.WriteString": true,
}

// A function follows its callees this deep, and this many of their calls, so
// that functions calling each other in rings end.
const (
	depth  = 4
	budget = 200
)

type check struct {
	pass  *analysis.Pass
	decls map[*types.Func]*ast.FuncDecl
	said  map[token.Pos]bool
	// reaching holds the functions that open, copy, flush or remove, or call
	// one that does.
	reaching map[*types.Func]bool
}

// walk is what one function and its callees have done so far.
type walk struct {
	read                      map[any]bool
	folders                   map[any]bool
	inside                    map[*types.Func]bool
	copied, flushed, inFolder bool
	followed                  int
}

func fresh() *walk {
	return &walk{read: map[any]bool{}, folders: map[any]bool{}, inside: map[*types.Func]bool{}}
}

// names maps a callee's parameters to what the caller handed in.
type names map[types.Object]any

func run(pass *analysis.Pass) (any, error) {
	c := check{pass, map[*types.Func]*ast.FuncDecl{}, map[token.Pos]bool{}, map[*types.Func]bool{}}
	var all []*ast.FuncDecl
	for _, f := range pass.Files {
		if gotest.IsTestFile(pass, f) {
			continue
		}
		for _, d := range f.Decls {
			fd, ok := d.(*ast.FuncDecl)
			if !ok || fd.Body == nil {
				continue
			}
			if fn, ok := pass.TypesInfo.Defs[fd.Name].(*types.Func); ok {
				c.decls[fn] = fd
				all = append(all, fd)
			}
		}
	}
	c.reach()
	for _, fd := range all {
		c.body(fresh(), fd.Body, names{})
	}
	for _, f := range pass.Files {
		if !gotest.IsTestFile(pass, f) {
			c.literals(f)
		}
	}
	return nil, nil
}

// literals reads each function literal as a function of its own. A deferred
// one is read with the function that defers it.
func (c check) literals(f *ast.File) {
	deferred := map[ast.Expr]bool{}
	ast.Inspect(f, func(n ast.Node) bool {
		switch n := n.(type) {
		case *ast.DeferStmt:
			deferred[n.Call.Fun] = true
		case *ast.FuncLit:
			if !deferred[n] {
				c.body(fresh(), n.Body, names{})
			}
		}
		return true
	})
}

// reach fills reaching, to a fixed point.
func (c check) reach() {
	for more := true; more; {
		more = false
		for fn, fd := range c.decls {
			if c.reaching[fn] {
				continue
			}
			ast.Inspect(fd.Body, func(n ast.Node) bool {
				call, ok := n.(*ast.CallExpr)
				if !ok || c.reaching[fn] {
					return !c.reaching[fn]
				}
				callee := gotest.Callee(c.pass.TypesInfo, call)
				if callee == nil {
					return true
				}
				if moves(spec.Func(callee)) || c.reaching[callee.Origin()] {
					c.reaching[fn], more = true, true
				}
				return true
			})
		}
	}
}

// moves reports whether a call of name bears on a move.
func moves(name string) bool {
	switch name {
	case "os.Open", "os.ReadFile", "os.DirFS", "os.File.Sync", "os.Remove", "os.RemoveAll":
		return true
	}
	return copies[name]
}

// body follows the calls of one function body.
func (c check) body(w *walk, body ast.Node, env names) {
	var stack []ast.Node
	var deferred []*ast.CallExpr
	ast.Inspect(body, func(n ast.Node) bool {
		if n == nil {
			last := stack[len(stack)-1]
			stack = stack[:len(stack)-1]
			switch last := last.(type) {
			case *ast.CallExpr:
				c.call(w, last, env)
			case *ast.AssignStmt:
				c.opened(w, last, env)
			}
			return true
		}
		switch n := n.(type) {
		case *ast.FuncLit, *ast.GoStmt:
			return false
		case *ast.DeferStmt:
			deferred = append(deferred, n.Call)
			return false
		}
		stack = append(stack, n)
		return true
	})
	for i := len(deferred) - 1; i >= 0; i-- {
		if lit, ok := deferred[i].Fun.(*ast.FuncLit); ok {
			c.body(w, lit.Body, env)
			continue
		}
		c.call(w, deferred[i], env)
	}
}

// opened notes a variable that os.Open gave.
func (c check) opened(w *walk, a *ast.AssignStmt, env names) {
	if len(a.Rhs) != 1 || len(a.Lhs) != 2 {
		return
	}
	call, ok := a.Rhs[0].(*ast.CallExpr)
	if !ok {
		return
	}
	w.folders[c.key(a.Lhs[0], env)] = spec.Func(gotest.Callee(c.pass.TypesInfo, call)) == "os.Open"
}

// key names a path or a file: its variable where it is one, else its text.
func (c check) key(e ast.Expr, env names) any {
	e = ast.Unparen(e)
	if id, ok := e.(*ast.Ident); ok {
		if obj := c.pass.TypesInfo.ObjectOf(id); obj != nil {
			if handed, ok := env[obj]; ok {
				return handed
			}
			return obj
		}
	}
	return types.ExprString(e)
}

func (c check) call(w *walk, call *ast.CallExpr, env names) {
	fn := gotest.Callee(c.pass.TypesInfo, call)
	if fn == nil {
		return
	}
	name := spec.Func(fn)
	switch {
	case (name == "os.Open" || name == "os.ReadFile" || name == "os.DirFS") && len(call.Args) == 1:
		w.read[c.key(call.Args[0], env)] = true
	case copies[name]:
		w.copied, w.flushed, w.inFolder = true, false, false
	case name == "os.File.Sync":
		sel, ok := ast.Unparen(call.Fun).(*ast.SelectorExpr)
		if ok && w.folders[c.key(sel.X, env)] {
			w.inFolder = true
		} else {
			w.flushed = true
		}
	case (name == "os.Remove" || name == "os.RemoveAll") && len(call.Args) == 1:
		if w.copied && w.read[c.key(call.Args[0], env)] && !(w.flushed && w.inFolder) {
			c.report(w, call.Pos())
		}
	default:
		c.own(w, fn, call, env)
	}
}

// own follows a call into a function of this package.
func (c check) own(w *walk, fn *types.Func, call *ast.CallExpr, env names) {
	fd := c.decls[fn.Origin()]
	if fd == nil || w.inside[fn.Origin()] || !c.reaching[fn.Origin()] || len(w.inside) >= depth || w.followed >= budget {
		return
	}
	w.followed++
	handed := names{}
	sig := fn.Origin().Signature()
	if recv := sig.Recv(); recv != nil {
		if sel, ok := ast.Unparen(call.Fun).(*ast.SelectorExpr); ok {
			handed[recv] = c.key(sel.X, env)
		}
	}
	for i := 0; i < sig.Params().Len() && i < len(call.Args); i++ {
		handed[sig.Params().At(i)] = c.key(call.Args[i], env)
	}
	w.inside[fn.Origin()] = true
	c.body(w, fd.Body, handed)
	delete(w.inside, fn.Origin())
}

func (c check) report(w *walk, at token.Pos) {
	if c.said[at] || marker.Allowed(c.pass, at, rule) {
		return
	}
	c.said[at] = true
	missing := "the copy and its folder"
	switch {
	case w.flushed:
		missing = "the copy's folder"
	case w.inFolder:
		missing = "the copy"
	}
	c.pass.Reportf(at, "the source is removed before %s is flushed (%s)", missing, rule)
}
