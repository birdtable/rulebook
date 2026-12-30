package registers

import (
	"encoding/json"
	"fmt"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"testing"
)

// The part of gates.registry.3 the rule data alone can show: no id stands twice,
// and each rule id a row cites is a rule. Whether a ticket, a file or a command a
// rule speaks of exists is not judged here.

type citing struct {
	ID        string          `json:"id"`
	Statement string          `json:"statement"`
	Reasoning json.RawMessage `json:"reasoning"`
	Relations json.RawMessage `json:"relations"`
	Bindings  json.RawMessage `json:"bindings"`
}

var ruleID = regexp.MustCompile(`\b[a-z][a-z0-9-]*\.[a-z][a-z0-9-]*\.[0-9]+\b`)

// brokenIDs names each id that stands twice and each id a row cites that no row
// has. A dotted word is taken as a rule id where its first part is some rule's.
func brokenIDs(rows []citing) []string {
	held := map[string]bool{}
	layers := map[string]bool{}
	var out []string
	for _, r := range rows {
		if held[r.ID] {
			out = append(out, r.ID+": the id stands twice")
		}
		held[r.ID] = true
		first, _, _ := strings.Cut(r.ID, ".")
		layers[first] = true
	}
	for _, r := range rows {
		text := strings.Join([]string{r.Statement, string(r.Reasoning), string(r.Relations), string(r.Bindings)}, " ")
		cited := ruleID.FindAllString(text, -1)
		slices.Sort(cited)
		for _, id := range slices.Compact(cited) {
			if first, _, _ := strings.Cut(id, "."); layers[first] && !held[id] {
				out = append(out, fmt.Sprintf("%s: it cites %s, which is no rule", r.ID, id))
			}
		}
	}
	return out
}

func TestEveryRuleIDIsOneRuleAndEveryCitedIDIsARule(t *testing.T) {
	files, err := filepath.Glob("../../../rulebook/*/*/rules/*.jsonl")
	if err != nil {
		t.Fatal(err)
	}
	var rows []citing
	for _, name := range files {
		rows = append(rows, read[citing](t, name)...)
	}
	if len(rows) == 0 {
		t.Fatal("no rule found, so nothing was checked")
	}
	for _, finding := range brokenIDs(rows) {
		t.Error(finding)
	}
}

func TestPlantedBrokenIDsAreNamed(t *testing.T) {
	control := []citing{{ID: "arch.ports.1", Statement: "See arch.ports.2 and example.com."}, {ID: "arch.ports.2"}}
	if got := brokenIDs(control); len(got) != 0 {
		t.Errorf("the control is named: %q", got)
	}
	for name, plant := range map[string]citing{
		"an id twice":            {ID: "arch.ports.2"},
		"a cited rule, not held": {ID: "arch.ports.3", Statement: "As arch.ports.9 says."},
		"one in the relations":   {ID: "arch.ports.3", Relations: json.RawMessage(`[{"to":"arch.gone.1"}]`)},
	} {
		if got := brokenIDs(append(slices.Clone(control), plant)); len(got) != 1 {
			t.Errorf("%s: got %q, want 1 finding", name, got)
		}
	}
}
