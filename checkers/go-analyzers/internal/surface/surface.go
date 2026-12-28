// Package surface writes the module's exports, one line each, to surface.txt
// at the module's root, so a change to what the checker code exports shows in
// review as a change to that file. Its test is the diff: it is red when the
// file is not what the code exports, and `go test ./internal/surface -update`
// writes it.
package surface

import (
	"bytes"
	"fmt"
	"go/ast"
	"go/parser"
	"go/printer"
	"go/token"
	"io/fs"
	"path"
	"sort"
	"strings"
)

// Of is the surface of the module in fsys, whose path is module: for each
// package, by import path, each exported declaration of its non-test files,
// printed without its body or comments. Folders named testdata are left out.
func Of(fsys fs.FS, module string) ([]byte, error) {
	fset := token.NewFileSet()
	var lines []string
	err := fs.WalkDir(fsys, ".", func(name string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() && d.Name() == "testdata" {
			return fs.SkipDir
		}
		if d.IsDir() || !strings.HasSuffix(name, ".go") || strings.HasSuffix(name, "_test.go") {
			return nil
		}
		src, err := fs.ReadFile(fsys, name)
		if err != nil {
			return err
		}
		f, err := parser.ParseFile(fset, name, src, parser.SkipObjectResolution)
		if err != nil {
			return err
		}
		pkg := path.Join(module, path.Dir(name))
		for _, d := range f.Decls {
			for _, n := range exported(d) {
				var b bytes.Buffer
				if err := printer.Fprint(&b, fset, n); err != nil {
					return fmt.Errorf("print a declaration of %s: %w", name, err)
				}
				lines = append(lines, pkg+": "+strings.Join(strings.Fields(b.String()), " "))
			}
		}
		return nil
	})
	if err != nil {
		return nil, fmt.Errorf("read the surface of %s: %w", module, err)
	}
	sort.Strings(lines)
	return []byte(strings.Join(lines, "\n") + "\n"), nil
}

// exported is each exported part of d, without bodies or comments.
func exported(d ast.Decl) []ast.Node {
	var out []ast.Node
	switch d := d.(type) {
	case *ast.FuncDecl:
		if d.Name.IsExported() && (d.Recv == nil || receiverExported(d.Recv)) {
			out = append(out, &ast.FuncDecl{Recv: d.Recv, Name: d.Name, Type: d.Type})
		}
	case *ast.GenDecl:
		for _, s := range d.Specs {
			switch s := s.(type) {
			case *ast.TypeSpec:
				if s.Name.IsExported() {
					out = append(out, &ast.GenDecl{Tok: token.TYPE, Specs: []ast.Spec{s}})
				}
			case *ast.ValueSpec:
				for _, n := range s.Names {
					if n.IsExported() {
						out = append(out, &ast.GenDecl{Tok: d.Tok, Specs: []ast.Spec{&ast.ValueSpec{Names: []*ast.Ident{n}, Type: s.Type}}})
					}
				}
			}
		}
	}
	return out
}

func receiverExported(recv *ast.FieldList) bool {
	t := recv.List[0].Type
	if s, ok := t.(*ast.StarExpr); ok {
		t = s.X
	}
	switch ix := t.(type) {
	case *ast.IndexExpr:
		t = ix.X
	case *ast.IndexListExpr:
		t = ix.X
	}
	id, ok := t.(*ast.Ident)
	return ok && id.IsExported()
}
