package registers

import (
	"encoding/json"
	"fmt"
	"maps"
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
// rule's id or does not hold its rule's page, "(rulebook layer/part, concern)".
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
		if !strings.HasPrefix(b.Options.Message, b.Rule+": ") {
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
		"no page":        {"store.seams.1: go through the seam", 1},
		"another's page": {"store.seams.1: go through the seam (rulebook aws/store, seams)", 1},
	} {
		if found := unnamed([]binding{of(test.message)}, tags, ruleTags); len(found) != test.want {
			t.Errorf("%s: %d findings, want %d: %v", name, len(found), test.want, found)
		}
	}
}

// textKeys are the option keys whose text a tool shows the reader.
var textKeys = []string{"message", "msg", "desc"}

// unled adds to found each text under at that does not open with rule's id.
func unled(found []string, rule, tool, at string, v any) []string {
	switch v := v.(type) {
	case map[string]any:
		for _, key := range slices.Sorted(maps.Keys(v)) {
			path := at + "." + key
			if text, is := v[key].(string); is && slices.Contains(textKeys, key) && !strings.HasPrefix(text, rule+": ") {
				found = append(found, fmt.Sprintf("%s: %s: %s does not open with %s", rule, tool, path, rule))
			}
			found = unled(found, rule, tool, path, v[key])
		}
	case []any:
		for i, in := range v {
			found = unled(found, rule, tool, fmt.Sprintf("%s[%d]", at, i), in)
		}
	}
	return found
}

// unledTexts names each text in the options of l's bindings that does not open
// with l's id, by rule, tool and the option's path.
func unledTexts(t *testing.T, l line) []string {
	t.Helper()
	var found []string
	for _, b := range l.Bindings {
		held, err := json.Marshal(b.Options)
		if err != nil {
			t.Fatal(err)
		}
		var options any
		if err := json.Unmarshal(held, &options); err != nil {
			t.Fatal(err)
		}
		found = unled(found, l.ID, b.Tool, "options", options)
	}
	return found
}

func TestEveryMessageWeWriteOpensWithItsRule(t *testing.T) {
	for _, l := range lines(t) {
		for _, found := range unledTexts(t, l) {
			t.Error(found)
		}
	}
}

func TestAMessageWithoutItsOwnRuleIsFound(t *testing.T) {
	for name, test := range map[string]struct {
		options string
		want    int
	}{
		"its own":            {`{"message":"a.b.1: no"}`, 0},
		"no id":              {`{"message":"no"}`, 1},
		"another's id":       {`{"message":"a.b.2: no"}`, 1},
		"in a list, no id":   {`{"paths":[{"name":"x","message":"a.b.1: no"},{"name":"y","message":"no"}]}`, 1},
		"a desc without one": {`{"deny":[{"desc":"no"}]}`, 1},
		"no text shown":      {`{"selector":"CallExpression"}`, 0},
	} {
		var l line
		row := `{"id":"a.b.1","bindings":[{"tool":"eslint","options":` + test.options + `}]}`
		if err := json.Unmarshal([]byte(row), &l); err != nil {
			t.Fatal(err)
		}
		if found := unledTexts(t, l); len(found) != test.want {
			t.Errorf("%s: %d findings, want %d: %v", name, len(found), test.want, found)
		}
	}
}
