package surface

import (
	"bytes"
	"flag"
	"os"
	"path/filepath"
	"testing"
	"testing/fstest"
)

var update = flag.Bool("update", false, "write surface.txt from the code")

// root is the module's root, from this package's folder.
var root = filepath.Join("..", "..")

const module = "github.com/birdtable/rulebook/checkers/go-analyzers/v3"

func TestTheSurfaceFileIsWhatTheCodeExports(t *testing.T) {
	got, err := Of(os.DirFS(root), module)
	if err != nil {
		t.Fatal(err)
	}
	file := filepath.Join(root, "surface.txt")
	if *update {
		if err := os.WriteFile(file, got, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	want, err := os.ReadFile(file)
	if err != nil {
		t.Fatalf("%v: write it with go test ./internal/surface -update", err)
	}
	if !bytes.Equal(got, want) {
		t.Errorf("surface.txt is not what the code exports: run go test ./internal/surface -update and review its diff\ngot:\n%s", got)
	}
}

func TestTheSurfaceHoldsExportsAloneWithoutBodies(t *testing.T) {
	fsys := fstest.MapFS{
		"a/a.go":                {Data: []byte("package a\n\n// Doc.\nfunc F(n int) int { return n }\n\nfunc g() {}\n\ntype T struct{ X int }\n\nfunc (T) M() {}\n\nfunc (t) m() {}\n\ntype t int\n\nfunc (t) N() {}\n\ntype P[K, W any] struct{}\n\nfunc (*P[K, W]) M() {}\n\nvar V, w = 1, 2\n")},
		"a/a_test.go":           {Data: []byte("package a\n\nfunc Test() {}\n")},
		"a/testdata/src/b/b.go": {Data: []byte("package b\n\nfunc B() {}\n")},
	}
	got, err := Of(fsys, "m")
	if err != nil {
		t.Fatal(err)
	}
	want := "m/a: func (*P[K, W]) M()\nm/a: func (T) M()\nm/a: func F(n int) int\nm/a: type P[K, W any] struct{}\nm/a: type T struct{ X int }\nm/a: var V\n"
	if string(got) != want {
		t.Errorf("got\n%s\nwant\n%s", got, want)
	}
}
