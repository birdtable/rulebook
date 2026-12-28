package registers

import (
	"encoding/json"
	"fmt"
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
	rows := read[T](t, "../../../rulebook/"+name+".jsonl")
	if len(rows) == 0 {
		t.Fatalf("%s.jsonl holds no row, so nothing was checked", name)
	}
	return rows
}

// wrongTags names each rule that, its subject tags set aside, does not hold
// exactly three tags, one of each of the dimensions layer, part and concern.
// How many subjects a rule names, and that each exists, subjects.sh holds.
func wrongTags(rules []rule, tags []tag, ruleTags []ruleTag) []string {
	dimension := map[string]string{}
	for _, t := range tags {
		dimension[t.Tag] = t.Dimension
	}
	held := map[string][]string{}
	for _, rt := range ruleTags {
		if dimension[rt.Tag] == "subject" {
			continue
		}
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
	rules, ruleTags, _, _ := bookRules(t)
	for _, finding := range wrongTags(rules, table[tag](t, "tags"), ruleTags) {
		t.Error(finding)
	}
}

func TestNoPairNumberStandsTwiceForARule(t *testing.T) {
	_, _, pairs, _ := bookRules(t)
	for _, finding := range repeatedPairs(pairs) {
		t.Error(finding)
	}
}

func TestPlantedWrongTagsAreNamed(t *testing.T) {
	tags := []tag{{"base", "layer"}, {"arch", "part"}, {"arch.ports", "concern"}, {"owner.core", "owner"}, {"subject.security", "subject"}}
	control := []string{"base", "arch", "arch.ports"}
	beside := []string{"base", "arch", "arch.ports", "subject.security"}
	for name, plant := range map[string][]string{
		"no tag":                           nil,
		"a missing concern":                {"base", "arch"},
		"a fourth tag":                     {"base", "arch", "arch.ports", "owner.core"},
		"two layers, no part":              {"base", "base", "arch.ports"},
		"a tag that is no tag":             {"base", "arch", "arch.gone"},
		"a subject in the concern's place": {"base", "arch", "subject.security"},
		"the control, unharmed":            control,
		"the control beside a subject":     beside,
	} {
		var held []ruleTag
		for _, id := range plant {
			held = append(held, ruleTag{"arch.ports.1", id})
		}
		want := 1
		if slices.Equal(plant, control) || slices.Equal(plant, beside) {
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

// ban is a binding with all it holds its ESLint rule to.
type ban struct {
	Rule    string          `json:"rule_id"`
	Tool    string          `json:"tool_id"`
	Entry   string          `json:"entry"`
	Value   json.RawMessage `json:"entry_value"`
	Options json.RawMessage `json:"options"`
}

// clashingBans names each ESLint binding that cannot reach the preset beside
// another: ESLint holds one setting for a rule, so a plain key may not stand
// beside named bans of it, and two plain bindings of a no-restricted rule may
// not differ in what they hold it to.
func clashingBans(bans []ban) []string {
	named := map[string]bool{}
	for _, b := range bans {
		if rule, _, ok := strings.Cut(b.Entry, ":"); ok && b.Tool == "eslint" {
			named[rule] = true
		}
	}
	first := map[string]string{}
	var out []string
	for _, b := range bans {
		if b.Tool != "eslint" || !strings.HasPrefix(b.Entry[strings.LastIndex(b.Entry, "/")+1:], "no-restricted-") || strings.Contains(b.Entry, ":") {
			continue
		}
		if named[b.Entry] {
			out = append(out, fmt.Sprintf("%s: binds %s with no ban's name, beside named bans of it", b.Rule, b.Entry))
		}
		held := string(b.Value) + " " + string(b.Options)
		was, seen := first[b.Entry]
		if !seen {
			first[b.Entry] = held
		} else if was != held {
			out = append(out, fmt.Sprintf("%s: binds %s with other options than another rule's binding of it", b.Rule, b.Entry))
		}
	}
	return out
}

func TestNoTwoBansOfAnESLintRuleClash(t *testing.T) {
	_, _, _, bans := bookRules(t)
	for _, finding := range clashingBans(bans) {
		t.Error(finding)
	}
}

func TestPlantedClashingBansAreNamed(t *testing.T) {
	plain := func(rule, entry, options string) ban {
		return ban{Rule: rule, Tool: "eslint", Entry: entry, Options: json.RawMessage(options)}
	}
	control := []ban{
		plain("arch.ports.1", "no-restricted-syntax:one", `{"selector":"a"}`),
		plain("arch.ports.2", "no-restricted-imports", `{"paths":[]}`),
		plain("arch.ports.3", "no-restricted-imports", `{"paths":[]}`),
	}
	if got := clashingBans(control); len(got) != 0 {
		t.Errorf("the control is named: %q", got)
	}
	for name, plant := range map[string]ban{
		"a plain key beside a named one": plain("arch.ports.4", "no-restricted-syntax", `{"selector":"b"}`),
		"two plain keys, options differ": plain("arch.ports.4", "no-restricted-imports", `{"paths":["a"]}`),
	} {
		if got := clashingBans(append(slices.Clone(control), plant)); len(got) != 1 {
			t.Errorf("%s: got %q, want 1 finding", name, got)
		}
	}
}
