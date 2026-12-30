// Package pairtest records one side of a rule's example pair, in a repository of its own.
package pairtest

import (
	"context"
	"encoding/json/v2"
	"os"
	"os/exec"
	"runtime"
	"strings"
	"testing"
)

// Taken is what write records under name, run with args on a copy of a side of the rule's pair.
func Taken(t *testing.T, rule, side, name string, write func(context.Context, []string) error, args ...string) string {
	t.Helper()
	if runtime.GOOS == "windows" {
		t.Skip("the pair's commands are shell scripts")
	}
	dir := t.TempDir()
	if err := os.CopyFS(dir, os.DirFS("../../testdata/rules/"+rule+"/pairs/1/"+side)); err != nil {
		t.Fatal(err)
	}
	t.Chdir(dir)
	t.Setenv("GITHUB_ACTIONS", "")
	t.Setenv("RECORD_COMMIT", "")
	t.Setenv("GIT_CONFIG_GLOBAL", os.DevNull)
	t.Setenv("GIT_CONFIG_NOSYSTEM", "1")
	for _, git := range [][]string{
		{"init", "-q"},
		{"add", "."},
		{"-c", "user.name=pair", "-c", "user.email=pair@example.invalid", "commit", "-qm", "pair"},
	} {
		if said, err := exec.CommandContext(t.Context(), "git", git...).CombinedOutput(); err != nil {
			t.Fatalf("git %s: %v: %s", strings.Join(git, " "), err, said)
		}
	}
	if err := write(t.Context(), args); err != nil {
		t.Fatal(err)
	}
	text, err := os.ReadFile(".gragas/runs/" + name + "/record.jsonl")
	if err != nil {
		t.Fatal(err)
	}
	return string(text)
}

// Holds reports each of want that the record does not hold.
func Holds(t *testing.T, record string, want ...string) {
	t.Helper()
	for _, w := range want {
		if !strings.Contains(record, w) {
			t.Errorf("the record lacks %s:\n%s", w, record)
		}
	}
}

// Items is the record's items: each line but the first.
func Items(t *testing.T, record string) []map[string]any {
	t.Helper()
	_, rest, _ := strings.Cut(strings.TrimSpace(record), "\n")
	var out []map[string]any
	for line := range strings.Lines(rest) {
		var item map[string]any
		if err := json.Unmarshal([]byte(line), &item); err != nil {
			t.Fatal(err)
		}
		out = append(out, item)
	}
	return out
}
