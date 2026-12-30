package leakcheck

import (
	"go/parser"
	"go/token"
	"os"
	"path/filepath"
	"testing"

	"golang.org/x/tools/go/analysis"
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

// A folder's name is no pattern: [ in it stands for itself.
func TestAFolderWithABracketInItsNameIsRead(t *testing.T) {
	t.Parallel()
	dir := filepath.Join(t.TempDir(), "a[1]")
	if err := os.Mkdir(dir, 0o700); err != nil {
		t.Fatal(err)
	}
	src := "package p\n\nimport \"go.uber.org/goleak\"\n\nfunc f() { goleak.VerifyNone(nil) }\n"
	if err := os.WriteFile(filepath.Join(dir, "p_test.go"), []byte(src), 0o600); err != nil {
		t.Fatal(err)
	}
	found, err := checked(&analysis.Pass{}, dir, []string{"go.uber.org/goleak.VerifyNone"})
	if err != nil || !found {
		t.Errorf("found %v, %v: want the check of p_test.go", found, err)
	}
}
