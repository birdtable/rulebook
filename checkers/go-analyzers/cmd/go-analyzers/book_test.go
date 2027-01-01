package main

import (
	"bufio"
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"

	"golang.org/x/tools/go/analysis"
	"golang.org/x/tools/go/analysis/checker"
	"golang.org/x/tools/go/packages"
)

// book is the rulebook this module stands in.
const book = "../../../../rulebook"

// pairModule is the module every pair of the tool go is.
const pairModule = "example.com/project"

type goRow struct {
	rule, entry, pairPath string
	pair                  int
	fills                 map[string]string
	flags                 map[string]json.RawMessage
}

// TestTheBooksPairs runs the analyzer of each `go` binding of the book over its pair, with each flag filled from its
// place's example: the bad side has findings, all in the file the binding names, and the good side has none.
func TestTheBooksPairs(t *testing.T) {
	rows := goRows(t)
	if len(rows) == 0 {
		t.Fatal("the book has no binding of the tool go, so nothing was run")
	}
	examples := placeExamples(t)
	for _, row := range rows {
		t.Run(row.rule, func(t *testing.T) {
			analyzer := analyzerNamed(t, row.entry)
			for name := range row.flags {
				place, form, _ := strings.Cut(row.fills["/flags/"+name], "|")
				example, ok := examples[place]
				if !ok {
					t.Fatalf("the flag %s is filled by the place %q, which has no example", name, place)
				}
				switch form {
				case "":
				case "imports":
					example = imports(t, example)
				default:
					t.Fatalf("the flag %s is filled by the form %q, which this test does not know", name, form)
				}
				setFlag(t, analyzer, name, strings.Join(example, ","))
			}
			pair := filepath.Join(book, "pairs", row.rule, strconv.Itoa(row.pair))
			bad := findings(t, analyzer, filepath.Join(pair, "bad"))
			if len(bad) == 0 {
				t.Errorf("%s says nothing of the bad side", row.entry)
			}
			for _, file := range bad {
				if file != row.pairPath {
					t.Errorf("a finding in %s, and the binding names %s", file, row.pairPath)
				}
			}
			if good := findings(t, analyzer, filepath.Join(pair, "good")); len(good) != 0 {
				t.Errorf("%s has findings on the good side: %v", row.entry, good)
			}
		})
	}
}

// imports is the folders of a place, each written folder/**, as the import paths a fill place|imports gives in the
// pairs' module: the folder's own package, then all below it.
func imports(t *testing.T, folders []string) []string {
	t.Helper()
	var paths []string
	for _, folder := range folders {
		name, ok := strings.CutSuffix(folder, "/**")
		if !ok || strings.ContainsAny(name, "*?[{") {
			t.Fatalf("%q is no folder/**, so it has no import path", folder)
		}
		paths = append(paths, pairModule+"/"+name+"$", pairModule+"/"+name+"/")
	}
	return paths
}

// lines hands each line of a table of the book to row.
func lines(t *testing.T, path string, row func([]byte)) {
	t.Helper()
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	s := bufio.NewScanner(bytes.NewReader(data))
	s.Buffer(nil, len(data)+1)
	for s.Scan() {
		row(s.Bytes())
	}
	if err := s.Err(); err != nil {
		t.Fatal(err)
	}
}

func goRows(t *testing.T) []goRow {
	t.Helper()
	files, err := filepath.Glob(filepath.Join(book, "*", "*", "rules", "*.jsonl"))
	if err != nil {
		t.Fatal(err)
	}
	var rows []goRow
	for _, file := range files {
		lines(t, file, func(line []byte) {
			var rule struct {
				ID       string `json:"id"`
				Bindings []struct {
					Tool     string            `json:"tool"`
					Entry    string            `json:"entry"`
					Pair     int               `json:"pair"`
					PairPath string            `json:"pair_path"`
					Fills    map[string]string `json:"fills"`
					Options  json.RawMessage   `json:"options"`
				} `json:"bindings"`
			}
			if err := json.Unmarshal(line, &rule); err != nil {
				t.Fatalf("%s: %v", file, err)
			}
			for _, b := range rule.Bindings {
				if b.Tool != "go" {
					continue
				}
				var options struct {
					Flags map[string]json.RawMessage `json:"flags"`
				}
				if len(b.Options) > 0 {
					if err := json.Unmarshal(b.Options, &options); err != nil {
						t.Fatalf("%s: %v", rule.ID, err)
					}
				}
				rows = append(rows, goRow{rule.ID, b.Entry, b.PairPath, b.Pair, b.Fills, options.Flags})
			}
		})
	}
	return rows
}

func placeExamples(t *testing.T) map[string][]string {
	t.Helper()
	examples := map[string][]string{}
	lines(t, filepath.Join(book, "places.jsonl"), func(line []byte) {
		var place struct {
			ID      string          `json:"place_id"`
			Example json.RawMessage `json:"example"`
		}
		if err := json.Unmarshal(line, &place); err != nil {
			t.Fatal(err)
		}
		// A place of one value holds its example as a text, which no flag here is filled by.
		var words []string
		if json.Unmarshal(place.Example, &words) == nil {
			examples[place.ID] = words
		}
	})
	return examples
}

func analyzerNamed(t *testing.T, name string) *analysis.Analyzer {
	t.Helper()
	for _, a := range analyzers {
		if a.Name == name {
			return a
		}
	}
	t.Fatalf("the program has no analyzer %q", name)
	return nil
}

// setFlag sets a flag for this test: an analyzer's flags are the program's, so each is put back.
func setFlag(t *testing.T, a *analysis.Analyzer, name, value string) {
	t.Helper()
	f := a.Flags.Lookup(name)
	if f == nil {
		t.Fatalf("%s has no flag %q", a.Name, name)
	}
	was := f.Value.String()
	if err := a.Flags.Set(name, value); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if err := a.Flags.Set(name, was); err != nil {
			t.Error(err)
		}
	})
}

// findings is the file of each finding of a in the module at dir, from the module's root.
func findings(t *testing.T, a *analysis.Analyzer, dir string) []string {
	t.Helper()
	root, err := filepath.Abs(dir)
	if err == nil {
		root, err = filepath.EvalSymlinks(root)
	}
	if err != nil {
		t.Fatal(err)
	}
	pkgs, err := packages.Load(&packages.Config{
		Mode: packages.LoadAllSyntax,
		Dir:  root,
		Env:  append(os.Environ(), "GOPROXY=off", "GOWORK=off", "GOFLAGS=-mod=readonly", "GOPACKAGESDRIVER=off"),
	}, "./...")
	if err != nil {
		t.Fatal(err)
	}
	if len(pkgs) == 0 || packages.PrintErrors(pkgs) > 0 {
		t.Fatalf("%s does not load", dir)
	}
	graph, err := checker.Analyze([]*analysis.Analyzer{a}, pkgs, nil)
	if err != nil {
		t.Fatal(err)
	}
	var files []string
	for _, act := range graph.Roots {
		if act.Err != nil {
			t.Fatal(act.Err)
		}
		for _, d := range act.Diagnostics {
			file, err := filepath.Rel(root, act.Package.Fset.Position(d.Pos).Filename)
			if err != nil {
				t.Fatal(err)
			}
			files = append(files, filepath.ToSlash(file))
		}
	}
	return files
}
