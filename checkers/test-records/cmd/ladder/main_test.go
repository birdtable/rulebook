package main

import (
	"context"
	"os"
	"runtime"
	"strings"
	"testing"
)

// taken is what the writer records on a copy of a side of the rule's pair.
func taken(t *testing.T, side string) string {
	t.Helper()
	if runtime.GOOS == "windows" {
		t.Skip("the pair's commands are shell scripts")
	}
	dir := t.TempDir()
	if err := os.CopyFS(dir, os.DirFS("../../testdata/rules/tests.admission.1/pairs/1/"+side)); err != nil {
		t.Fatal(err)
	}
	t.Chdir(dir)
	t.Setenv("GITHUB_ACTIONS", "")
	t.Setenv("RECORD_COMMIT", strings.Repeat("a", 40))
	if err := write(context.Background(), []string{"ladder.json"}); err != nil {
		t.Fatal(err)
	}
	text, err := os.ReadFile(".gragas/runs/ladder/record.jsonl")
	if err != nil {
		t.Fatal(err)
	}
	return string(text)
}

func has(t *testing.T, text string, wants ...string) {
	t.Helper()
	for _, want := range wants {
		if !strings.Contains(text, want) {
			t.Errorf("the record lacks %s:\n%s", want, text)
		}
	}
}

func TestLadderWritesHowEachStepCameOut(t *testing.T) {
	for side, broken := range map[string]string{"good": "fail", "bad": "pass"} {
		t.Run(side, func(t *testing.T) {
			has(t, taken(t, side), `"items":8`, `{"item":"admission","tests":["adds"]}`,
				`"step":"build","result":"pass"`, `"step":"shuffle","seed":2,"result":"pass"`,
				`"step":"break","result":"`+broken+`"`, `"step":"repeat","result":"pass"`)
		})
	}
}
