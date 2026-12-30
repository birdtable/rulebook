package main

import (
	"context"
	"os"
	"runtime"
	"strings"
	"testing"
)

// taken is what the writer records on a copy of a side of the rule's pair.
func taken(t *testing.T, side string, change ...string) string {
	t.Helper()
	if runtime.GOOS == "windows" {
		t.Skip("the pair's commands are shell scripts")
	}
	dir := t.TempDir()
	if err := os.CopyFS(dir, os.DirFS("../../testdata/rules/ts.lint-config.4/pairs/1/"+side)); err != nil {
		t.Fatal(err)
	}
	t.Chdir(dir)
	if len(change) == 2 {
		config, err := os.ReadFile("edit-lint.json")
		if err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile("edit-lint.json", []byte(strings.Replace(string(config), change[0], change[1], 1)), 0o644); err != nil {
			t.Fatal(err)
		}
	}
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
			has(t, taken(t, side), `"item":"edit-lint","file":"src/a.ts","engine":"eslint","slow-start":true,"warm":`+warm+`,"typed":false,"millis":`)
		})
	}
}

// A project cannot say its engine starts fast: the flag comes from the engine's name, and an unknown one is slow.
func TestEditLintSaysWhichEnginesStartSlowly(t *testing.T) {
	for engine, slow := range map[string]string{"eslint": "true", "oxlint": "false", "biome": "false", "other": "true"} {
		t.Run(engine, func(t *testing.T) {
			has(t, taken(t, "good", `"eslint"`, `"`+engine+`"`), `"engine":"`+engine+`","slow-start":`+slow+`,"warm":true,`)
		})
	}
}

func TestEditLintRefusesAConfigThatSaysHowItsEngineStarts(t *testing.T) {
	t.Chdir(t.TempDir())
	config := `{"files":[{"file":"a.ts","engine":"eslint","slow-start":false,"command":["true"]}]}`
	if err := os.WriteFile("edit-lint.json", []byte(config), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := write(context.Background(), []string{"edit-lint.json"}); err == nil || !strings.Contains(err.Error(), "slow-start") {
		t.Fatalf("the config's word on slow-start is not refused: %v", err)
	}
}
