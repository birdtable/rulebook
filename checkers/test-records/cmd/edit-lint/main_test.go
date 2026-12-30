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
	if err := os.CopyFS(dir, os.DirFS("../../testdata/rules/ts.lint-config.4/pairs/1/"+side)); err != nil {
		t.Fatal(err)
	}
	t.Chdir(dir)
	t.Setenv("GITHUB_ACTIONS", "")
	t.Setenv("RECORD_COMMIT", strings.Repeat("a", 40))
	if err := write(context.Background(), []string{"edit-lint.json"}); err != nil {
		t.Fatal(err)
	}
	text, err := os.ReadFile(".gragas/runs/edit-lint/record.jsonl")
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

func TestEditLintWritesEachFilesTimeAndItsEngine(t *testing.T) {
	for side, warm := range map[string]string{"good": "true", "bad": "false"} {
		t.Run(side, func(t *testing.T) {
			has(t, taken(t, side), `"item":"edit-lint","file":"src/a.ts","engine":"eslint","warm":`+warm+`,"typed":false,"millis":`)
		})
	}
}
