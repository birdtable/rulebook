package registers

import (
	"fmt"
	"slices"
	"strings"
	"testing"
)

// An ast-grep message is all a person sees of a finding, so it has to say which
// rule was broken and where that rule is read.

type binding struct {
	Rule    string `json:"rule_id"`
	Tool    string `json:"tool_id"`
	Entry   string `json:"entry"`
	Options struct {
		Message string `json:"message"`
	} `json:"options"`
}

// unnamed names each ast-grep binding whose message does not open with its
// rule's id, alone or in the list of the rules that share the entry, names there a
// rule not bound to that entry, or does not hold its rule's page, "(rulebook layer/part, concern)".
func unnamed(bindings []binding, tags []tag, ruleTags []ruleTag) []string {
	dimension := map[string]string{}
	for _, t := range tags {
		dimension[t.Tag] = t.Dimension
	}
	held := map[string]map[string]string{}
	for _, rt := range ruleTags {
		if held[rt.Rule] == nil {
			held[rt.Rule] = map[string]string{}
		}
		held[rt.Rule][dimension[rt.Tag]] = rt.Tag
	}
	bound := map[string][]string{}
	for _, b := range bindings {
		if b.Tool == "ast-grep" {
			bound[b.Entry] = append(bound[b.Entry], b.Rule)
		}
	}
	var found []string
	for _, b := range bindings {
		if b.Tool != "ast-grep" {
			continue
		}
		of := held[b.Rule]
		_, concern, _ := strings.Cut(of["concern"], ".")
		page := fmt.Sprintf("(rulebook %s/%s, %s)", of["layer"], of["part"], concern)
		opens, _, named := strings.Cut(b.Options.Message, ": ")
		if !named || !slices.Contains(strings.Split(opens, ", "), b.Rule) {
			found = append(found, b.Entry+": the message does not open with "+b.Rule)
		}
		if named {
			for _, id := range strings.Split(opens, ", ") {
				if !slices.Contains(bound[b.Entry], id) {
					found = append(found, b.Entry+": the message names "+id+", which is not bound to the entry")
				}
			}
		}
		if !strings.Contains(b.Options.Message, page) {
			found = append(found, b.Entry+": the message does not hold "+page)
		}
	}
	return found
}

func TestEveryAstGrepMessageNamesItsRuleAndPage(t *testing.T) {
	bindings := astGrepBindings(t)
	_, ruleTags, _, _ := bookRules(t)
	if !slices.ContainsFunc(bindings, func(b binding) bool { return b.Tool == "ast-grep" }) {
		t.Fatal("the book holds no ast-grep binding, so nothing was checked")
	}
	for _, found := range unnamed(bindings, table[tag](t, "tags"), ruleTags) {
		t.Error(found)
	}
}

func TestAMessageWithoutItsRuleOrPageIsFound(t *testing.T) {
	tags := []tag{{"data", "layer"}, {"store", "part"}, {"store.seams", "concern"}}
	var ruleTags []ruleTag
	for _, rule := range []string{"store.seams.1", "store.seams.2"} {
		ruleTags = append(ruleTags, ruleTag{rule, "data"}, ruleTag{rule, "store"}, ruleTag{rule, "store.seams"})
	}
	of := func(rule, entry, message string) binding {
		b := binding{Rule: rule, Tool: "ast-grep", Entry: entry}
		b.Options.Message = message
		return b
	}
	one := func(message string) []binding { return []binding{of("store.seams.1", "seam", message)} }
	const page = "go through the seam (rulebook data/store, seams)"
	const list = "store.seams.2, store.seams.1: " + page
	for name, test := range map[string]struct {
		bindings []binding
		want     int
	}{
		"both named":          {one("store.seams.1: " + page), 0},
		"no rule":             {one(page), 1},
		"no page":             {one("store.seams.1: go through the seam"), 1},
		"another's page":      {one("store.seams.1: go through the seam (rulebook aws/store, seams)"), 1},
		"two on one entry":    {[]binding{of("store.seams.1", "seam", list), of("store.seams.2", "seam", list)}, 0},
		"its own id left out": {one("some.other.9: " + page), 2},
		"an id of no rule":    {one("store.seams.1, some.other.9: " + page), 1},
		"a rule of another entry": {[]binding{
			of("store.seams.1", "seam", list), of("store.seams.2", "other", "store.seams.2: "+page),
		}, 1},
	} {
		if found := unnamed(test.bindings, tags, ruleTags); len(found) != test.want {
			t.Errorf("%s: %d findings, want %d: %v", name, len(found), test.want, found)
		}
	}
}
