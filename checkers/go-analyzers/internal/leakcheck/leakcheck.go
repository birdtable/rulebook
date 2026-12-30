// Package leakcheck holds the leak half of go.concurrency.6: a package that
// starts a goroutine is tested with a leak check.
package leakcheck

import (
	"go/ast"
	"go/parser"
	"go/token"
	"os"
	"path"
	"path/filepath"
	"slices"
	"strconv"
	"strings"

	"golang.org/x/tools/go/analysis"

	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/gotest"
)

const goleak = "go.uber.org/goleak"

// starters are the library methods that start a goroutine, told by the type
// that declares them and not by their name alone.
var starters = []string{
	"(*sync.WaitGroup).Go",
	"(*golang.org/x/sync/errgroup.Group).Go",
	"(*golang.org/x/sync/errgroup.Group).TryGo",
}

// Analyzer reports a go statement of a non-test file, or a call of a starter, when no test file of the
// package, its own or of package p_test, calls goleak.VerifyTestMain,
// goleak.VerifyNone or one of the project's helpers. A package with no test
// file has no such call, so it is reported.
var Analyzer = &analysis.Analyzer{
	Name: "leakcheck",
	Doc:  "reports a goroutine in a package whose tests check for no leak (go.concurrency.6)",
	Run:  run,
}

var helpers string

func init() {
	Analyzer.Flags.StringVar(&helpers, "helpers", "",
		"the project's own leak-check functions, each as importpath.Name, separated by commas")
}

func run(pass *analysis.Pass) (any, error) {
	var starts []token.Pos
	var dir string // the folder of the first file that starts one
	for _, f := range pass.Files {
		if gotest.IsTestFile(pass, f) {
			continue
		}
		ast.Inspect(f, func(n ast.Node) bool {
			switch n := n.(type) {
			case *ast.GoStmt:
				starts = append(starts, n.Pos())
			case *ast.CallExpr:
				if fn := gotest.Callee(pass.TypesInfo, n); fn != nil && slices.Contains(starters, fn.FullName()) {
					starts = append(starts, n.Pos())
				}
			}
			return true
		})
		if dir == "" && len(starts) > 0 {
			dir = folder(pass.Fset, f)
		}
	}
	if len(starts) == 0 {
		return nil, nil
	}
	checks := []string{goleak + ".VerifyTestMain", goleak + ".VerifyNone"}
	for _, h := range strings.Split(helpers, ",") {
		if h = strings.TrimSpace(h); h != "" {
			checks = append(checks, h)
		}
	}
	found, err := checked(pass, dir, checks)
	if err != nil || found {
		return nil, err
	}
	for _, pos := range starts {
		pass.Reportf(pos, "go.concurrency.6: this package starts a goroutine and none of its tests checks for a leak; call goleak.VerifyTestMain in its TestMain")
	}
	return nil, nil
}

// folder is the folder f lies in. For a file that imports "C", go vet hands
// over cgo's own copy in its work folder, whose line directive names the file.
func folder(fset *token.FileSet, f *ast.File) string {
	name := fset.File(f.Package).Name()
	if strings.HasSuffix(name, ".cgo1.go") {
		name = fset.Position(f.Package).Filename
	}
	return filepath.Dir(name)
}

// checked reports whether a test file of the package's folder calls one of
// checks. The folder is read, not the pass: go vet hands the files of package
// p_test over only in a later pass, after this one has reported, and another
// driver may hand the package over with no test file. A call counts when its
// qualifier is the name the file imports the check's package under. A file the
// build leaves out does not count.
func checked(pass *analysis.Pass, dir string, checks []string) (bool, error) {
	// Listed, not globbed: a [ in the folder's name is no pattern. A folder that
	// cannot be listed holds no test file.
	entries, _ := os.ReadDir(dir)
	for _, entry := range entries {
		base := entry.Name()
		name := filepath.Join(dir, base)
		if !strings.HasSuffix(base, "_test.go") || strings.HasPrefix(base, "_") || strings.HasPrefix(base, ".") ||
			slices.ContainsFunc(pass.IgnoredFiles, func(s string) bool { return filepath.Base(s) == base }) {
			continue
		}
		src, err := os.ReadFile(name)
		if err != nil {
			return false, err
		}
		f, err := parser.ParseFile(token.NewFileSet(), name, src, parser.SkipObjectResolution)
		if err != nil {
			return false, err
		}
		if calls(f, checks) {
			return true, nil
		}
	}
	return false, nil
}

func calls(f *ast.File, checks []string) bool {
	imports := map[string]string{}
	for _, spec := range f.Imports {
		p, err := strconv.Unquote(spec.Path.Value)
		if err != nil {
			continue
		}
		name := path.Base(p)
		if spec.Name != nil {
			name = spec.Name.Name
		}
		imports[name] = p
	}
	found := false
	ast.Inspect(f, func(n ast.Node) bool {
		if call, ok := n.(*ast.CallExpr); ok {
			if sel, ok := call.Fun.(*ast.SelectorExpr); ok {
				if x, ok := sel.X.(*ast.Ident); ok && imports[x.Name] != "" {
					found = found || slices.Contains(checks, imports[x.Name]+"."+sel.Sel.Name)
				}
			}
		}
		return !found
	})
	return found
}
