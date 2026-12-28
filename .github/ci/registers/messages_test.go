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
// rule's id, alone or in the list of the rules that share the entry, or does not hold its rule's page, "(rulebook layer/part, concern)".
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
	ruleTags := []ruleTag{{"store.seams.1", "data"}, {"store.seams.1", "store"}, {"store.seams.1", "store.seams"}}
	of := func(message string) binding {
		b := binding{Rule: "store.seams.1", Tool: "ast-grep", Entry: "seam"}
		b.Options.Message = message
		return b
	}
	for name, test := range map[string]struct {
		message string
		want    int
	}{
		"both named":     {"store.seams.1: go through the seam (rulebook data/store, seams)", 0},
		"no rule":        {"go through the seam (rulebook data/store, seams)", 1},
		"one of two":     {"store.seams.2, store.seams.1: go through the seam (rulebook data/store, seams)", 0},
		"not in the two": {"store.seams.2, store.seams.3: go through the seam (rulebook data/store, seams)", 1},
		"no page":        {"store.seams.1: go through the seam", 1},
		"another's page": {"store.seams.1: go through the seam (rulebook aws/store, seams)", 1},
	} {
		if found := unnamed([]binding{of(test.message)}, tags, ruleTags); len(found) != test.want {
			t.Errorf("%s: %d findings, want %d: %v", name, len(found), test.want, found)
		}
	}
}
