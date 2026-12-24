// Package spec reads the flags that name a project's functions, types and
// packages: import/path.Func or import/path.Type.Method, with an argument's
// position, counted from 1, after # where one is needed.
package spec

import (
	"fmt"
	"go/types"
	"strconv"
	"strings"
	"unicode"
)

// Items is the items of a comma separated flag. An unset flag holds none. An
// empty item or one with a space is an error, so it is never read as silence.
func Items(name, flag string) ([]string, error) {
	if flag == "" {
		return nil, nil
	}
	items := strings.Split(flag, ",")
	for _, item := range items {
		if item == "" || strings.ContainsFunc(item, unicode.IsSpace) {
			return nil, fmt.Errorf("-%s: %q is empty or holds a space", name, item)
		}
	}
	return items, nil
}

// Symbols is Items where each has at least dots names after its package, as
// import/path.Name (1) and import/path.Type.Field (2) do.
func Symbols(name, flag string, dots int) ([]string, error) {
	items, err := Items(name, flag)
	for _, item := range items {
		last := item[strings.LastIndex(item, "/")+1:]
		if strings.Count(last, ".") < dots || strings.HasSuffix(last, ".") {
			return nil, fmt.Errorf("-%s: %q does not name %s", name, item, symbolForms[dots])
		}
	}
	return items, err
}

var symbolForms = map[int]string{1: "import/path.Name", 2: "import/path.Type.Field"}

// Set reports each item.
func Set(items []string) map[string]bool {
	out := map[string]bool{}
	for _, item := range items {
		out[item] = true
	}
	return out
}

// Pair is an error when one of two flags that only work together is set and
// the other is not.
func Pair(one, oneValue, other, otherValue string) error {
	if (oneValue == "") != (otherValue == "") {
		return fmt.Errorf("-%s and -%s are set together or not at all", one, other)
	}
	return nil
}

// Calls reads a flag of functions, each with its argument's position. A flag
// that is set and malformed is an error, so it is never read as silence.
func Calls(name, flag string) (map[string]int, error) {
	out := map[string]int{}
	items, err := Items(name, flag)
	if err != nil {
		return nil, err
	}
	for _, item := range items {
		fn, pos, found := strings.Cut(item, "#")
		n, err := strconv.Atoi(pos)
		last := fn[strings.LastIndex(fn, "/")+1:]
		if !found || err != nil || n < 1 || !strings.Contains(last, ".") {
			return nil, fmt.Errorf("-%s: %q is not import/path.Func#argument", name, item)
		}
		if at, named := out[fn]; named && at != n {
			return nil, fmt.Errorf("-%s: %q is named twice, with two positions", name, fn)
		}
		out[fn] = n
	}
	return out, nil
}

// Path is a package's import path: one compiled for its test may be named
// "p [p.test]".
func Path(pkg *types.Package) string {
	path, _, _ := strings.Cut(pkg.Path(), " [")
	return path
}

// Named is import/path.Type of t or of what it points to, or "".
func Named(t types.Type) string {
	if p, ok := types.Unalias(t).(*types.Pointer); ok {
		t = p.Elem()
	}
	n, ok := types.Unalias(t).(*types.Named)
	if !ok || n.Obj().Pkg() == nil {
		return ""
	}
	return Path(n.Obj().Pkg()) + "." + n.Obj().Name()
}

// Func is fn as a flag names it, or "".
func Func(fn *types.Func) string {
	if fn == nil || fn.Pkg() == nil {
		return ""
	}
	if recv := fn.Signature().Recv(); recv != nil {
		if named := Named(recv.Type()); named != "" {
			return named + "." + fn.Name()
		}
		return ""
	}
	return Path(fn.Pkg()) + "." + fn.Name()
}
