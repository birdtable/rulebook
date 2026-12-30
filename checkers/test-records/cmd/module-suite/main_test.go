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
	if err := os.CopyFS(dir, os.DirFS("../../testdata/rules/go.style.6/pairs/1/"+side)); err != nil {
		t.Fatal(err)
	}
	t.Chdir(dir)
	t.Setenv("GITHUB_ACTIONS", "")
	t.Setenv("RECORD_COMMIT", strings.Repeat("a", 40))
	if err := write(context.Background(), []string{"modules.json"}); err != nil {
		t.Fatal(err)
	}
	text, err := os.ReadFile(".gragas/runs/module-suite/record.jsonl")
	if err != nil {
		t.Fatal(err)
	}
	return string(text)
}

func TestModuleSuiteWritesWhatTheTestsReachedAndTheEmptiedRun(t *testing.T) {
	for side, reached := range map[string]string{"good": `["store"]`, "bad": `["store","billing"]`} {
		t.Run(side, func(t *testing.T) {
			text := taken(t, side)
			for _, want := range []string{`"item":"suite-module","module":"orders","allowed":["store"],"reached":` + reached,
				`{"item":"suite-emptied","module":"orders","full":"pass","emptied":"fail"}`} {
				if !strings.Contains(text, want) {
					t.Errorf("the record lacks %s:\n%s", want, text)
				}
			}
		})
	}
}
