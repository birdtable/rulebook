package leakcheck

import (
	"go/parser"
	"go/token"
	"path/filepath"
	"testing"
)

func TestTheFolderOfACgoCopyIsTheFolderOfItsFile(t *testing.T) {
	t.Parallel()
	for name, want := range map[string]string{
		"/work/b001/a.cgo1.go": "/src/p",
		"/src/q/a.go":          "/src/q",
	} {
		fset := token.NewFileSet()
		f, err := parser.ParseFile(fset, name, "//line /src/p/a.go:1:1\npackage p\n", parser.ParseComments)
		if err != nil {
			t.Fatal(err)
		}
		if got := filepath.ToSlash(folder(fset, f)); got != want {
			t.Errorf("%s: %s, want %s", name, got, want)
		}
	}
}
