package registers

import (
	"bufio"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
)

// The book's rules, one a line in rulebook/<layer>/<part>/rules/<concern>.jsonl,
// each holding its own tags, pairs and bindings.

type line struct {
	ID    string   `json:"id"`
	Tags  []string `json:"tags"`
	Pairs []struct {
		Number int `json:"number"`
	} `json:"pairs"`
	Bindings []struct {
		Tool    string                     `json:"tool"`
		Entry   string                     `json:"entry"`
		Value   json.RawMessage            `json:"value"`
		Options map[string]json.RawMessage `json:"options"`
	} `json:"bindings"`
}

func lines(t *testing.T) []line {
	t.Helper()
	files, err := filepath.Glob("../../../rulebook/*/*/rules/*.jsonl")
	if err != nil {
		t.Fatal(err)
	}
	var all []line
	for _, name := range files {
		all = append(all, read[line](t, name)...)
	}
	if len(all) == 0 {
		t.Fatal("no rule found, so nothing was checked")
	}
	return all
}

func read[T any](t *testing.T, name string) []T {
	t.Helper()
	file, err := os.Open(name)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = file.Close() }()
	var rows []T
	scanner := bufio.NewScanner(file)
	scanner.Buffer(nil, 1<<20)
	for scanner.Scan() {
		var row T
		if err := json.Unmarshal(scanner.Bytes(), &row); err != nil {
			t.Fatalf("%s: line %d: %v", name, len(rows)+1, err)
		}
		rows = append(rows, row)
	}
	if err := scanner.Err(); err != nil {
		t.Fatalf("%s: %v", name, err)
	}
	return rows
}

func bookRules(t *testing.T) (rules []rule, ruleTags []ruleTag, pairs []pair, bans []ban) {
	t.Helper()
	for _, l := range lines(t) {
		rules = append(rules, rule{l.ID})
		for _, tag := range l.Tags {
			ruleTags = append(ruleTags, ruleTag{l.ID, tag})
		}
		for _, p := range l.Pairs {
			pairs = append(pairs, pair{l.ID, p.Number})
		}
		for _, b := range l.Bindings {
			options, err := json.Marshal(b.Options)
			if err != nil {
				t.Fatal(err)
			}
			bans = append(bans, ban{l.ID, b.Tool, b.Entry, b.Value, options})
		}
	}
	return rules, ruleTags, pairs, bans
}

func astGrepBindings(t *testing.T) []binding {
	t.Helper()
	var out []binding
	for _, l := range lines(t) {
		for _, b := range l.Bindings {
			if b.Tool != "ast-grep" {
				continue
			}
			row := binding{Rule: l.ID, Tool: b.Tool, Entry: b.Entry}
			if held, ok := b.Options["message"]; ok {
				if err := json.Unmarshal(held, &row.Options.Message); err != nil {
					t.Fatalf("%s: %s: %v", l.ID, b.Entry, err)
				}
			}
			out = append(out, row)
		}
	}
	return out
}
