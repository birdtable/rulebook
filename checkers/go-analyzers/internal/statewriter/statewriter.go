// Package statewriter holds one part of daemon.units.4: each state file has one
// writer.
package statewriter

import (
	"fmt"
	"go/ast"
	"go/constant"
	"go/token"
	"go/types"
	"strings"

	"golang.org/x/tools/go/analysis"

	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/gotest"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/spec"
)

const rule = "daemon.units.4"

// Analyzer reports an os write of a path that a -writers constructor made, in
// a package other than the one named as that file's writer. The path is
// followed through variables of one file, filepath.Join, Clean and +, and
// through filepath.Dir where the call takes a whole folder. Test files are not
// read.
var Analyzer = &analysis.Analyzer{
	Name: "statewriter",
	Doc:  "reports a state file written outside its one writer (daemon.units.4)",
	Run:  run,
}

var writers string

// takes is the os functions that write, with the positions of their paths.
var takes = map[string][]int{
	"os.Create":           {0},
	"os.WriteFile":        {0},
	"io/ioutil.WriteFile": {0},
	"os.OpenFile":         {0},
	"os.Truncate":         {0},
	"os.Remove":           {0},
	"os.RemoveAll":        {0},
	"os.Rename":           {0, 1},
	"os.Link":             {1},
	"os.Symlink":          {1},
}

// parse reads the flag, import/path.Func@import/path of the writer, comma
// separated, into each constructor's writer.
func parse(flag string) (map[string]string, error) {
	items, err := spec.Items("statewriter.writers", flag)
	if err != nil {
		return nil, err
	}
	out := map[string]string{}
	for _, item := range items {
		fn, owner, found := strings.Cut(item, "@")
		if !found || owner == "" || !strings.Contains(fn[strings.LastIndex(fn, "/")+1:], ".") {
			return nil, fmt.Errorf("-statewriter.writers: %q is not import/path.Func@writer/package", item)
		}
		if had, named := out[fn]; named && had != owner {
			return nil, fmt.Errorf("-statewriter.writers: %q is given two writers", fn)
		}
		out[fn] = owner
	}
	return out, nil
}

type check struct {
	pass   *analysis.Pass
	owners map[string]string
	values map[types.Object][]ast.Expr
}

func run(pass *analysis.Pass) (any, error) {
	owners, err := parse(writers)
	if err != nil || len(owners) == 0 {
		return nil, err
	}
	for _, f := range pass.Files {
		if gotest.IsTestFile(pass, f) {
			continue
		}
		c := check{pass, owners, assigned(pass.TypesInfo, f)}
		ast.Inspect(f, func(n ast.Node) bool {
			if call, ok := n.(*ast.CallExpr); ok {
				c.call(call)
			}
			return true
		})
	}
	return nil, nil
}

// assigned maps each variable of f to every value it is given. Of a call with
// several results, the first variable holds the call.
func assigned(info *types.Info, f *ast.File) map[types.Object][]ast.Expr {
	values := map[types.Object][]ast.Expr{}
	note := func(l ast.Expr, value ast.Expr) {
		if id, ok := l.(*ast.Ident); ok {
			if obj := info.ObjectOf(id); obj != nil {
				values[obj] = append(values[obj], value)
			}
		}
	}
	ast.Inspect(f, func(n ast.Node) bool {
		switch n := n.(type) {
		case *ast.AssignStmt:
			if len(n.Rhs) == len(n.Lhs) {
				for i, l := range n.Lhs {
					note(l, n.Rhs[i])
				}
			} else if len(n.Rhs) == 1 {
				note(n.Lhs[0], n.Rhs[0])
			}
		case *ast.ValueSpec:
			if len(n.Values) == len(n.Names) {
				for i, id := range n.Names {
					note(id, n.Values[i])
				}
			} else if len(n.Values) == 1 {
				note(n.Names[0], n.Values[0])
			}
		}
		return true
	})
	return values
}

func (c check) call(call *ast.CallExpr) {
	fn := gotest.Callee(c.pass.TypesInfo, call)
	name := spec.Func(fn)
	if name == "os.OpenFile" && len(call.Args) == 3 && readOnly(c.pass.TypesInfo, fn.Pkg(), call.Args[1]) {
		return
	}
	// These take a folder as a whole, with what is in it.
	whole := name == "os.Remove" || name == "os.RemoveAll" || name == "os.Rename"
	for _, at := range takes[name] {
		if at >= len(call.Args) {
			continue
		}
		made, owner := c.made(call.Args[at], whole, map[types.Object]bool{})
		if made != "" && owner != spec.Path(c.pass.Pkg) {
			c.pass.Reportf(call.Args[at].Pos(), "%s makes a state file that %s writes: ask it to (%s)", made, owner, rule)
		}
	}
}

// readOnly reports whether flag is a constant with none of the bits that
// write, as os, the package of the call, numbers them.
func readOnly(info *types.Info, os *types.Package, flag ast.Expr) bool {
	v := info.Types[flag].Value
	if v == nil || v.Kind() != constant.Int {
		return false
	}
	for _, name := range []string{"O_WRONLY", "O_RDWR", "O_CREATE", "O_TRUNC", "O_APPEND"} {
		bit, ok := os.Scope().Lookup(name).(*types.Const)
		if !ok || constant.Sign(constant.BinaryOp(v, token.AND, bit.Val())) != 0 {
			return false
		}
	}
	return true
}

// made is the constructor whose path e holds, with that file's writer, or "".
// Where whole is set, the folder of that path counts as holding it.
func (c check) made(e ast.Expr, whole bool, seen map[types.Object]bool) (string, string) {
	switch e := ast.Unparen(e).(type) {
	case *ast.BinaryExpr:
		if name, owner := c.made(e.X, false, seen); name != "" {
			return name, owner
		}
		return c.made(e.Y, false, seen)
	case *ast.CallExpr:
		name := spec.Func(gotest.Callee(c.pass.TypesInfo, e))
		if owner, ok := c.owners[name]; ok {
			return name, owner
		}
		if name == "path/filepath.Join" || name == "path/filepath.Clean" || name == "path/filepath.Dir" && whole {
			for _, arg := range e.Args {
				if made, owner := c.made(arg, whole && name != "path/filepath.Join", seen); made != "" {
					return made, owner
				}
			}
		}
	case *ast.Ident:
		obj := c.pass.TypesInfo.ObjectOf(e)
		if obj == nil || seen[obj] {
			return "", ""
		}
		seen[obj] = true
		for _, value := range c.values[obj] {
			if name, owner := c.made(value, whole, seen); name != "" {
				return name, owner
			}
		}
	}
	return "", ""
}

func init() {
	Analyzer.Flags.StringVar(&writers, "writers", "", "each state file's path constructor and its one writer, import/path.Func@import/path, comma separated")
}
