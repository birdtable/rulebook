// Package selectinsert holds postgres.schema.3: an insert that follows a
// select of the same table is a check and then an act, which two writers both
// pass.
package selectinsert

import (
	"go/ast"
	"go/constant"
	"regexp"
	"strings"

	"golang.org/x/tools/go/analysis"

	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/gotest"
	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/marker"
)

const rule = "postgres.schema.3"

// Analyzer reports an insert with no `on conflict` into a table that the same
// function selects from earlier in its source. It reads the constant strings
// handed to calls, whatever the call is named. Test files are not read.
var Analyzer = &analysis.Analyzer{
	Name: "selectinsert",
	Doc:  "reports a select of a table followed by a plain insert into it (postgres.schema.3)",
	Run:  run,
}

var (
	selects  = regexp.MustCompile(`(?i)^\s*select\b`)
	sources  = regexp.MustCompile(`(?i)\b(?:from|join)\s+([\w."]+)`)
	inserts  = regexp.MustCompile(`(?i)^\s*insert\s+into\s+([\w."]+)`)
	conflict = regexp.MustCompile(`(?i)\bon\s+conflict\b`)
)

func run(pass *analysis.Pass) (any, error) {
	for _, f := range pass.Files {
		if gotest.IsTestFile(pass, f) {
			continue
		}
		for _, d := range f.Decls {
			if fn, ok := d.(*ast.FuncDecl); ok && fn.Body != nil {
				read(pass, fn.Body)
			}
		}
	}
	return nil, nil
}

// read walks one function in source order, function literals included.
func read(pass *analysis.Pass, body *ast.BlockStmt) {
	selected := map[string]bool{}
	ast.Inspect(body, func(n ast.Node) bool {
		call, ok := n.(*ast.CallExpr)
		if !ok {
			return true
		}
		for _, arg := range call.Args {
			value := pass.TypesInfo.Types[arg].Value
			if value == nil || value.Kind() != constant.String {
				continue
			}
			sql := constant.StringVal(value)
			if selects.MatchString(sql) {
				for _, m := range sources.FindAllStringSubmatch(sql, -1) {
					selected[table(m[1])] = true
				}
				continue
			}
			m := inserts.FindStringSubmatch(sql)
			if m == nil || !selected[table(m[1])] || conflict.MatchString(sql) || marker.Allowed(pass, call.Pos(), rule) {
				continue
			}
			pass.Reportf(call.Pos(), "a select of %s and then an insert into it: two writers both pass the select; "+
				"put a unique index on the key and insert with `on conflict` (%s)", table(m[1]), rule)
		}
		return true
	})
}

// table is a table's name as two statements may both write it.
func table(name string) string {
	return strings.TrimPrefix(strings.ToLower(strings.ReplaceAll(name, `"`, "")), "public.")
}
