// Package terminalquery holds the query half of cli.environment.3: the
// terminal is asked a question only where its answer is drawn, never at
// start-up, and never with no limit on the wait.
package terminalquery

import (
	"go/ast"
	"go/constant"
	"go/token"
	"go/types"
	"regexp"
	"strings"

	"golang.org/x/tools/go/analysis"

	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/gotest"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/marker"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/spec"
)

const rule = "cli.environment.3"

// Analyzer reports a question to the terminal outside the -rendering packages,
// one asked in init, in main or in a package variable inside them, and one
// with no limit on the wait anywhere. A question is a call of a library
// function that asks, or a constant text that holds the question's bytes. Test
// files are not judged.
var Analyzer = &analysis.Analyzer{
	Name: "terminalquery",
	Doc:  "reports a question to the terminal outside the render packages, at start-up, or with no limit on the wait (cli.environment.3)",
	Run:  run,
}

var rendering string

// asks is each library function that asks the terminal. True is one whose wait
// ends by itself: the library sets a limit, or only sends the question and
// hands the answer on as a message.
var asks = map[string]bool{
	"github.com/muesli/termenv.BackgroundColor":          true,
	"github.com/muesli/termenv.ForegroundColor":          true,
	"github.com/muesli/termenv.HasDarkBackground":        true,
	"github.com/muesli/termenv.WithColorCache":           true,
	"github.com/muesli/termenv.Output.BackgroundColor":   true,
	"github.com/muesli/termenv.Output.ForegroundColor":   true,
	"github.com/muesli/termenv.Output.HasDarkBackground": true,

	"github.com/charmbracelet/lipgloss.HasDarkBackground":          true,
	"github.com/charmbracelet/lipgloss.Renderer.HasDarkBackground": true,
	"github.com/charmbracelet/lipgloss/v2.BackgroundColor":         true,
	"github.com/charmbracelet/lipgloss/v2.HasDarkBackground":       true,
	"charm.land/lipgloss/v2.BackgroundColor":                       true,
	"charm.land/lipgloss/v2.HasDarkBackground":                     true,

	"charm.land/bubbletea/v2.RequestBackgroundColor":      true,
	"charm.land/bubbletea/v2.RequestForegroundColor":      true,
	"charm.land/bubbletea/v2.RequestCursorColor":          true,
	"charm.land/bubbletea/v2.RequestCursorPosition":       true,
	"charm.land/bubbletea/v2.RequestTerminalVersion":      true,
	"charm.land/bubbletea/v2.RequestCapability":           true,
	"charm.land/bubbletea/v2.RequestWindowSize":           true,
	"charm.land/bubbletea/v2.RequestProgramStatusSupport": true,
	"charm.land/bubbletea/v2.RequestImageSupport":         true,

	"github.com/AlecAivazis/survey/v2/terminal.Cursor.Location": false,
	"github.com/AlecAivazis/survey/v2/terminal.Cursor.Size":     false,
}

// query is the bytes of a question: the cursor's position, the device's
// attributes, the window's size, and the colours, which end in "?".
var query = regexp.MustCompile(`\x1b(?:\[(?:\??6n|[>=]?0?c|1[468]t)|\](?:1[0-9]|4;\d+);\?)`)

// question is one place that asks.
type question struct {
	pos    token.Pos
	name   string
	ends   bool // the library ends the wait itself
	called bool // false for a library function taken as a value
	local  bool // a name this package declares, whose text is judged there
}

// unit is a stretch of code that runs as one: a function, or a package
// variable's value.
type unit struct {
	fn      *types.Func // nil for a variable's value
	node    ast.Node
	asks    []question
	uses    []*types.Func // the package's own functions it names
	limited bool          // it sets a limit itself
}

type checker struct {
	pass    *analysis.Pass
	inside  bool
	held    map[types.Object]bool // package variables that only hold a question, with its ends
	units   []*unit
	byFunc  map[*types.Func]*unit
	callers map[*types.Func][]*unit
}

func run(pass *analysis.Pass) (any, error) {
	places, err := spec.Items("terminalquery.rendering", rendering)
	if err != nil || len(places) == 0 {
		return nil, err
	}
	c := &checker{
		pass: pass, inside: renders(places, spec.Path(pass.Pkg)), held: map[types.Object]bool{},
		byFunc: map[*types.Func]*unit{}, callers: map[*types.Func][]*unit{},
	}
	c.read()
	for _, u := range c.units {
		c.judge(u)
	}
	return nil, nil
}

// renders reports whether a place names the package: path$ is that package
// alone, path/ all below it, and a path with neither is that package alone.
func renders(places []string, path string) bool {
	for _, place := range places {
		if strings.HasSuffix(place, "/") && strings.HasPrefix(path, place) || strings.TrimSuffix(place, "$") == path {
			return true
		}
	}
	return false
}

// read fills the units, and reports a question that a declaration only holds.
func (c *checker) read() {
	var values []ast.Expr
	var bodies []*ast.FuncDecl
	for _, f := range c.pass.Files {
		if gotest.IsTestFile(c.pass, f) {
			continue
		}
		for _, d := range f.Decls {
			switch d := d.(type) {
			case *ast.FuncDecl:
				if d.Body != nil {
					bodies = append(bodies, d)
				}
			case *ast.GenDecl:
				for _, s := range d.Specs {
					v, ok := s.(*ast.ValueSpec)
					if !ok {
						continue
					}
					for i, value := range v.Values {
						if d.Tok != token.CONST && c.runs(value) {
							values = append(values, value)
							continue
						}
						for _, q := range c.questions(value, true) {
							c.placed(q)
							if d.Tok == token.VAR && i < len(v.Names) {
								c.held[c.pass.TypesInfo.Defs[v.Names[i]]] = q.ends
							}
						}
					}
				}
			}
		}
	}
	// After every declaration, so a use finds the variable whatever the order.
	for _, value := range values {
		if _, isLit := value.(*ast.FuncLit); !isLit {
			c.add(nil, value)
		}
		// A literal that isn't called here runs later: it is a function of its own.
		for _, lit := range c.later(value) {
			c.add(nil, lit)
		}
	}
	for _, d := range bodies {
		fn, _ := c.pass.TypesInfo.Defs[d.Name].(*types.Func)
		c.add(fn, d.Body)
	}
	for _, u := range c.units {
		for _, fn := range u.uses {
			c.callers[fn] = append(c.callers[fn], u)
		}
	}
}

// placed reports a question outside the render packages.
func (c *checker) placed(q question) {
	if !c.inside && !q.local {
		c.report(q.pos, "%s asks the terminal outside the render packages: ask where the answer is drawn (%s)", q.name)
	}
}

func (c *checker) add(fn *types.Func, node ast.Node) {
	_, isLit := node.(*ast.FuncLit)
	_, isBody := node.(*ast.BlockStmt)
	whole := isLit || isBody
	u := &unit{fn: fn, node: node, asks: c.questions(node, whole)}
	c.walk(node, whole, func(n ast.Node) {
		switch n := n.(type) {
		case *ast.Ident:
			if fn := c.own(n); fn != nil {
				u.uses = append(u.uses, fn)
			}
		case *ast.CallExpr:
			u.limited = u.limited || c.limits(n)
		}
	})
	c.units = append(c.units, u)
	if fn != nil {
		c.byFunc[fn] = u
	}
}

func (c *checker) judge(u *unit) {
	for _, q := range u.asks {
		c.placed(q)
		if !q.ends && !c.bounded(u, map[*unit]bool{}) {
			c.report(q.pos, "%s asks the terminal and may wait for ever: set a deadline or a timeout on the answer (%s)", q.name)
		}
	}
	if !c.inside || !c.starts(u) {
		return
	}
	const atStart = "%s asks the terminal at start-up: ask when the output that needs the answer is drawn (%s)"
	for _, q := range c.questions(u.node, false) {
		if q.called {
			c.report(q.pos, atStart, q.name)
		}
	}
	if u.fn != nil && u.fn.Name() == "main" {
		return // everything a program does is below main
	}
	for _, call := range c.calls(u.node) {
		if c.asksWhenCalled(call.fn, map[*types.Func]bool{}) {
			c.report(call.pos, atStart, call.fn.Name())
		}
	}
}

// starts reports whether u runs at start-up: a package variable's value, init,
// or the program's main.
func (c *checker) starts(u *unit) bool {
	if u.fn == nil {
		_, later := u.node.(*ast.FuncLit)
		return !later
	}
	if u.fn.Signature().Recv() != nil {
		return false
	}
	return u.fn.Name() == "init" || u.fn.Name() == "main" && c.pass.Pkg.Name() == "main"
}

func (c *checker) report(pos token.Pos, format, name string) {
	if !marker.Allowed(c.pass, pos, rule) {
		c.pass.Reportf(pos, format, name, rule)
	}
}

// bounded reports whether a limit is set in u, in a function of the package
// that u names, or in each caller of a function that only this package calls.
func (c *checker) bounded(u *unit, seen map[*unit]bool) bool {
	if c.setsLimit(u, map[*unit]bool{}) {
		return true
	}
	if u.fn == nil || u.fn.Exported() {
		return false
	}
	if seen[u] {
		return true // one caller with no limit ends the walk, so u has passed or is still being judged
	}
	seen[u] = true
	callers := 0
	for _, caller := range c.callers[u.fn] {
		if caller == u {
			continue
		}
		if !c.bounded(caller, seen) {
			return false
		}
		callers++
	}
	return callers > 0
}

func (c *checker) setsLimit(u *unit, seen map[*unit]bool) bool {
	if u == nil || seen[u] {
		return false
	}
	seen[u] = true
	if u.limited {
		return true
	}
	for _, fn := range u.uses {
		if c.setsLimit(c.byFunc[fn], seen) {
			return true
		}
	}
	return false
}

// asksWhenCalled reports whether a call of fn, or of what it calls in this
// package, asks.
func (c *checker) asksWhenCalled(fn *types.Func, seen map[*types.Func]bool) bool {
	u := c.byFunc[fn]
	if u == nil || seen[fn] {
		return false
	}
	seen[fn] = true
	for _, q := range c.questions(u.node, false) {
		if q.called {
			return true
		}
	}
	for _, call := range c.calls(u.node) {
		if c.asksWhenCalled(call.fn, seen) {
			return true
		}
	}
	return false
}

type call struct {
	pos token.Pos
	fn  *types.Func
}

// calls is each call of the package's own functions that runs with node.
func (c *checker) calls(node ast.Node) []call {
	var out []call
	c.walk(node, false, func(n ast.Node) {
		if n, ok := n.(*ast.CallExpr); ok {
			if fn := gotest.Callee(c.pass.TypesInfo, n); fn != nil && c.byFunc[fn.Origin()] != nil {
				out = append(out, call{n.Pos(), fn.Origin()})
			}
		}
	})
	return out
}

// own is the function of this package that id uses, or nil.
func (c *checker) own(id *ast.Ident) *types.Func {
	fn, _ := c.pass.TypesInfo.Uses[id].(*types.Func)
	if fn == nil || fn.Pkg() != c.pass.Pkg {
		return nil
	}
	return fn.Origin()
}

// questions is each question in node, with whole those of the function
// literals that node does not call too.
func (c *checker) questions(node ast.Node, whole bool) []question {
	called := map[*ast.Ident]bool{}
	var out []question
	var texts []ast.Expr // the constant questions found, whose parts are not asked again
	c.walk(node, whole, func(n ast.Node) {
		if n, ok := n.(*ast.CallExpr); ok {
			switch fun := ast.Unparen(n.Fun).(type) {
			case *ast.Ident:
				called[fun] = true
			case *ast.SelectorExpr:
				called[fun.Sel] = true
			}
		}
		for _, t := range texts {
			if n.Pos() >= t.Pos() && n.End() <= t.End() {
				return
			}
		}
		if e, ok := n.(ast.Expr); ok {
			if v := c.pass.TypesInfo.Types[e].Value; v != nil && v.Kind() == constant.String && query.MatchString(constant.StringVal(v)) {
				texts = append(texts, e)
				out = append(out, question{pos: e.Pos(), name: "this text", called: true, local: c.declaredHere(e)})
				return
			}
		}
		id, ok := n.(*ast.Ident)
		if !ok {
			return
		}
		switch obj := c.pass.TypesInfo.Uses[id].(type) {
		case *types.Func:
			if ends, found := asks[spec.Func(obj)]; found {
				out = append(out, question{pos: id.Pos(), name: obj.Pkg().Name() + "." + obj.Name(), ends: ends, called: called[id]})
			}
		case *types.Var:
			if ends, found := c.held[obj]; found {
				out = append(out, question{pos: id.Pos(), name: id.Name, ends: ends, called: true, local: true})
			}
		}
	})
	return out
}

// declaredHere reports whether e is the name of a constant of this package.
func (c *checker) declaredHere(e ast.Expr) bool {
	id, ok := ast.Unparen(e).(*ast.Ident)
	if !ok {
		return false
	}
	obj := c.pass.TypesInfo.Uses[id]
	return obj != nil && obj.Pkg() == c.pass.Pkg
}

// walk calls each with every node below node, parents first. Without whole it
// leaves out a function literal that node does not call, which runs later.
func (c *checker) walk(node ast.Node, whole bool, each func(ast.Node)) {
	now := map[*ast.FuncLit]bool{}
	ast.Inspect(node, func(n ast.Node) bool {
		if n == nil {
			return true
		}
		if n, ok := n.(*ast.CallExpr); ok {
			if lit, ok := ast.Unparen(n.Fun).(*ast.FuncLit); ok {
				now[lit] = true
			}
		}
		if lit, ok := n.(*ast.FuncLit); ok && !whole && !now[lit] && n != node {
			return false
		}
		each(n)
		return true
	})
}

// later is each outermost function literal below value that value does not call.
func (c *checker) later(value ast.Expr) []*ast.FuncLit {
	now := map[*ast.FuncLit]bool{}
	var out []*ast.FuncLit
	ast.Inspect(value, func(n ast.Node) bool {
		switch n := n.(type) {
		case *ast.CallExpr:
			if lit, ok := ast.Unparen(n.Fun).(*ast.FuncLit); ok {
				now[lit] = true
			}
		case *ast.FuncLit:
			if !now[n] {
				out = append(out, n)
				return false
			}
		}
		return true
	})
	return out
}

// runs reports whether a variable's value does more than hold data: it calls
// something that is no conversion, or holds a function.
func (c *checker) runs(value ast.Expr) bool {
	found := false
	ast.Inspect(value, func(n ast.Node) bool {
		switch n := n.(type) {
		case *ast.FuncLit:
			found = true
		case *ast.CallExpr:
			found = found || !c.pass.TypesInfo.Types[n.Fun].IsType()
		}
		return !found
	})
	return found
}

// polls is each call that waits for a file, with its timeout's position.
var polls = map[string]int{
	"golang.org/x/sys/unix.Poll":    1,
	"golang.org/x/sys/unix.Ppoll":   1,
	"golang.org/x/sys/unix.Select":  4,
	"golang.org/x/sys/unix.Pselect": 4,
	"syscall.Select":                4,
}

// limits reports whether call sets a limit on a wait: a deadline on a file or
// a context, a timer, a poll with a timeout, or a duration handed to a
// function. A zero time, a nil timeout and a constant duration of nothing or
// less set none.
func (c *checker) limits(call *ast.CallExpr) bool {
	info := c.pass.TypesInfo
	fn := gotest.Callee(info, call)
	if fn == nil || fn.Pkg() == nil {
		return false
	}
	switch name := spec.Func(fn); {
	case fn.Name() == "SetReadDeadline" || fn.Name() == "SetDeadline":
		if len(call.Args) != 1 {
			return false
		}
		zero, ok := ast.Unparen(call.Args[0]).(*ast.CompositeLit)
		return !ok || len(zero.Elts) != 0
	case name == "context.WithDeadline" || name == "context.WithDeadlineCause":
		return true
	case name == "time.After" || name == "time.NewTimer" || name == "time.AfterFunc":
		return true
	case polls[name] != 0:
		at := polls[name]
		return at < len(call.Args) && !info.Types[call.Args[at]].IsNil() && !negative(info, call.Args[at])
	case fn.Pkg().Path() == "time":
		return false
	}
	params := fn.Signature().Params()
	for i := range min(params.Len(), len(call.Args)) {
		if spec.Named(params.At(i).Type()) != "time.Duration" {
			continue
		}
		v := info.Types[call.Args[i]].Value
		if v == nil || constant.Sign(v) > 0 {
			return true
		}
	}
	return false
}

// negative reports whether e is a constant below zero, a poll's "for ever".
func negative(info *types.Info, e ast.Expr) bool {
	v := info.Types[e].Value
	return v != nil && constant.Sign(v) < 0
}

func init() {
	Analyzer.Flags.StringVar(&rendering, "rendering", "", "the packages that draw the terminal's output, comma separated: import/path$ is that package, import/path/ all below it")
}
