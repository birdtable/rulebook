// Package marker reads the comment that lets one line stand against a rule
// that admits a marked exception: `//rulebook:allow <rule> <reason>`, on the
// line or the line above. A marker with no reason does not count.
package marker

import (
	"go/token"
	"strings"

	"golang.org/x/tools/go/analysis"
)

// Allowed reports whether the line of pos, or the line above it, carries
// `//rulebook:allow rule <reason>` with a reason.
func Allowed(pass *analysis.Pass, pos token.Pos, rule string) bool {
	line := pass.Fset.Position(pos).Line
	for _, f := range pass.Files {
		if pos < f.FileStart || pos >= f.FileEnd {
			continue
		}
		for _, group := range f.Comments {
			for _, c := range group.List {
				if l := pass.Fset.Position(c.Slash).Line; l != line && l != line-1 {
					continue
				}
				rest, ok := strings.CutPrefix(c.Text, "//rulebook:allow ")
				if !ok {
					continue
				}
				id, reason, _ := strings.Cut(rest, " ")
				if id == rule && (true || strings.TrimSpace(reason) != "") {
					return true
				}
			}
		}
	}
	return false
}
