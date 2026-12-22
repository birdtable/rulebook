package registers

import (
	"bufio"
	"encoding/json"
	"fmt"
	"os"
	"slices"
	"strings"
	"testing"
)

// The counts on the book's tables that gragas validate does not make.

type tag struct {
	Tag       string `json:"tag_id"`
	Dimension string `json:"dimension_id"`
}

type ruleTag struct {
	Rule string `json:"rule_id"`
	Tag  string `json:"tag_id"`
}

type rule struct {
	Rule string `json:"rule_id"`
}

type pair struct {
	Rule   string `json:"rule_id"`
	Number int    `json:"number"`
}

func table[T any](t *testing.T, name string) []T {
	t.Helper()
	file, err := os.Open("../../../rulebook/" + name + ".jsonl")
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = file.Close() }()
	var rows []T
	lines := bufio.NewScanner(file)
	lines.Buffer(nil, 1<<20)
	for lines.Scan() {
		var row T
		if err := json.Unmarshal(lines.Bytes(), &row); err != nil {
			t.Fatalf("%s.jsonl: line %d: %v", name, len(rows)+1, err)
		}
		rows = append(rows, row)
	}
	if err := lines.Err(); err != nil {
		t.Fatalf("%s.jsonl: %v", name, err)
	}
	if len(rows) == 0 {
		t.Fatalf("%s.jsonl holds no row, so nothing was checked", name)
	}
	return rows
}

// wrongTags names each rule that does not hold exactly three tags, one of each
// of the dimensions layer, part and concern.
func wrongTags(rules []rule, tags []tag, ruleTags []ruleTag) []string {
	dimension := map[string]string{}
	for _, t := range tags {
		dimension[t.Tag] = t.Dimension
	}
	held := map[string][]string{}
	for _, rt := range ruleTags {
		held[rt.Rule] = append(held[rt.Rule], dimension[rt.Tag])
	}
	var out []string
	for _, r := range rules {
		got := held[r.Rule]
		slices.Sort(got)
		if !slices.Equal(got, []string{"concern", "layer", "part"}) {
			out = append(out, fmt.Sprintf("%s: its tags are of the dimensions %q, not one each of concern, layer and part", r.Rule, strings.Join(got, ", ")))
		}
	}
	return out
}

// repeatedPairs names each pair number that stands twice for one rule.
func repeatedPairs(pairs []pair) []string {
	seen := map[pair]bool{}
	var out []string
	for _, p := range pairs {
		if seen[p] {
			out = append(out, fmt.Sprintf("%s: the pair number %d stands twice", p.Rule, p.Number))
		}
		seen[p] = true
	}
	return out
}

func TestEveryRuleHasOneTagOfLayerPartAndConcern(t *testing.T) {
	for _, finding := range wrongTags(table[rule](t, "rules"), table[tag](t, "tags"), table[ruleTag](t, "rule_tags")) {
		t.Error(finding)
	}
}

func TestNoPairNumberStandsTwiceForARule(t *testing.T) {
	for _, finding := range repeatedPairs(table[pair](t, "example_pairs")) {
		t.Error(finding)
	}
}

func TestPlantedWrongTagsAreNamed(t *testing.T) {
	tags := []tag{{"base", "layer"}, {"arch", "part"}, {"arch.ports", "concern"}, {"owner.core", "owner"}}
	control := []string{"base", "arch", "arch.ports"}
	for name, plant := range map[string][]string{
		"no tag":                nil,
		"a missing concern":     {"base", "arch"},
		"a fourth tag":          {"base", "arch", "arch.ports", "owner.core"},
		"two layers, no part":   {"base", "base", "arch.ports"},
		"a tag that is no tag":  {"base", "arch", "arch.gone"},
		"the control, unharmed": control,
	} {
		var held []ruleTag
		for _, id := range plant {
			held = append(held, ruleTag{"arch.ports.1", id})
		}
		want := 1
		if slices.Equal(plant, control) {
			want = 0
		}
		if got := wrongTags([]rule{{"arch.ports.1"}}, tags, held); len(got) != want {
			t.Errorf("%s: got %q, want %d findings", name, got, want)
		}
	}
}

func TestAPlantedRepeatedPairNumberIsNamed(t *testing.T) {
	control := []pair{{"arch.ports.1", 1}, {"arch.ports.1", 2}, {"arch.ports.2", 1}}
	if got := repeatedPairs(control); len(got) != 0 {
		t.Errorf("the control is named: %q", got)
	}
	if got := repeatedPairs(append(control, pair{"arch.ports.1", 2})); len(got) != 1 {
		t.Errorf("a number written twice: got %q, want 1 finding", got)
	}
}
