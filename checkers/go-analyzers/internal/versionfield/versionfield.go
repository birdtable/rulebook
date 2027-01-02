// Package versionfield holds the written half of store.schemas.2: a versioned
// file carries its version inside it.
package versionfield

import (
	"go/ast"
	"go/types"
	"reflect"
	"strings"
	"unicode"

	"golang.org/x/tools/go/analysis"

	"github.com/birdtable/rulebook/checkers/go-analyzers/v3/internal/spec"
)

const rule = "store.schemas.2"

// Analyzer reports a struct handed to a -write function that has no version
// field: an exported field that the file's text keeps, whose name or tag has
// the word version, or is format, schema or v whole. The field may stand in an
// embedded struct, or in a struct that one of the fields holds. A value of any
// other type, such as any, []byte, a map or a slice, is not judged, and nor is
// a type that writes its own text with a Marshal method. Test files are not
// read.
var Analyzer = &analysis.Analyzer{
	Name: "versionfield",
	Doc:  "reports a stored file's type with no version field (store.schemas.2)",
	Run:  run,
}

var write string

func run(pass *analysis.Pass) (any, error) {
	calls, err := spec.Calls("versionfield.write", write)
	if err != nil || len(calls) == 0 {
		return nil, err
	}
	return nil, spec.Arguments(pass, calls, rule, func(arg ast.Expr) {
		t := types.Unalias(pass.TypesInfo.TypeOf(arg))
		if p, ok := t.(*types.Pointer); ok {
			t = types.Unalias(p.Elem())
		}
		s, ok := t.Underlying().(*types.Struct)
		if !ok || marshals(t) || versioned(s, 1, map[visit]bool{}) {
			return
		}
		pass.Reportf(arg.Pos(), "the stored type %s has no version field: add one, such as Version int, and write it with every file (%s)",
			types.TypeString(t, types.RelativeTo(pass.Pkg)), rule)
	})
}

// marshals reports whether t, or a pointer to it, has a method that writes its
// text or bytes, such as MarshalJSON: what is in that text is not read here.
func marshals(t types.Type) bool {
	methods := types.NewMethodSet(types.NewPointer(t))
	for m := range methods.Methods() {
		if name := m.Obj().Name(); m.Obj().Exported() && strings.HasPrefix(name, "Marshal") {
			return true
		}
	}
	return false
}

// visit is a struct looked through with that many fields still to go down.
type visit struct {
	s    *types.Struct
	deep int
}

// versioned reports whether s has a version field, in itself, in a struct it
// embeds, or in one that a field holds, deep fields down.
func versioned(s *types.Struct, deep int, seen map[visit]bool) bool {
	if seen[visit{s, deep}] {
		return false
	}
	seen[visit{s, deep}] = true
	for i := range s.NumFields() {
		f, tags := s.Field(i), names(s.Tag(i))
		if len(tags) == 1 && tags[0] == "-" {
			continue
		}
		inner := f.Type()
		if p, ok := types.Unalias(inner).(*types.Pointer); ok {
			inner = p.Elem()
		}
		held, isStruct := inner.Underlying().(*types.Struct)
		switch {
		case f.Embedded() && isStruct:
			if versioned(held, deep, seen) {
				return true
			}
		case !f.Exported():
		case isVersion(f.Name()):
			return true
		case isStruct && deep > 0 && versioned(held, deep-1, seen):
			return true
		}
		for _, tag := range tags {
			if f.Exported() && isVersion(tag) {
				return true
			}
		}
	}
	return false
}

// names is the name each part of a field's tag gives it, as json:"version".
func names(tag string) []string {
	var out []string
	for _, key := range []string{"json", "yaml", "toml", "xml", "cbor", "msgpack"} {
		value, ok := reflect.StructTag(tag).Lookup(key)
		if name, _, _ := strings.Cut(value, ","); ok && name != "" {
			out = append(out, name)
		}
	}
	return out
}

// isVersion reports whether name has the word version, in camel case or parted
// by a sign, or is format, schema or v whole.
func isVersion(name string) bool {
	switch strings.ToLower(name) {
	case "format", "schema", "v":
		return true
	}
	var word strings.Builder
	runes := []rune(name)
	for i, r := range runes {
		if !unicode.IsLetter(r) || starts(runes, i) {
			if strings.EqualFold(word.String(), "version") {
				return true
			}
			word.Reset()
		}
		if unicode.IsLetter(r) {
			word.WriteRune(r)
		}
	}
	return strings.EqualFold(word.String(), "version")
}

// starts reports whether a word of camel case starts at i: an upper letter after
// a lower one, or the last upper letter of a run, as the V of APIVersion.
func starts(name []rune, i int) bool {
	return i > 0 && unicode.IsUpper(name[i]) &&
		(unicode.IsLower(name[i-1]) || (i+1 < len(name) && unicode.IsLower(name[i+1])))
}

func init() {
	Analyzer.Flags.StringVar(&write, "write", "", "the functions that write a value to a versioned file, import/path.Func:argument of the value, comma separated")
}
