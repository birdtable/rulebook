package main

import (
	"context"
	"os"
	"os/exec"
	"runtime"
	"strings"
	"testing"
)

// isolated is the environment of a child process: a home and temp folder of its own, and the PATH alone.
func isolated(t *testing.T) []string {
	t.Helper()
	home := t.TempDir()
	return []string{"HOME=" + home, "TMPDIR=" + home, "PATH=" + os.Getenv("PATH")}
}

// taken is what the writer records on a copy of a side of the rule's pair.
func taken(t *testing.T, side string) string {
	t.Helper()
	if runtime.GOOS == "windows" {
		t.Skip("the pair's commands are shell scripts")
	}
	dir := t.TempDir()
	if err := os.CopyFS(dir, os.DirFS("../../testdata/rules/tests.measures.4/pairs/1/"+side)); err != nil {
		t.Fatal(err)
	}
	t.Chdir(dir)
	t.Setenv("GITHUB_ACTIONS", "")
	t.Setenv("RECORD_COMMIT", strings.Repeat("a", 40))
	history := exec.Command("sh", "history.sh")
	history.Env = isolated(t)
	if out, err := history.CombinedOutput(); err != nil {
		t.Fatalf("history.sh: %v: %s", err, out)
	}
	if err := write(context.Background(), []string{"test-report.json"}); err != nil {
		t.Fatal(err)
	}
	text, err := os.ReadFile(".gragas/runs/test-report/record.jsonl")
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

func TestTestReportWritesTheSharesTheCandidatesAndTheDeletedTests(t *testing.T) {
	for side, reason := range map[string]string{"good": `,"reason":"the journey holds the same lines"}`, "bad": "}"} {
		t.Run(side, func(t *testing.T) {
			text := taken(t, side)
			has(t, text, `{"item":"test-report","window_days":30,"levels":["journey","unit"],"candidates":1,"deleted":1}`,
				`{"item":"level-share","level":"journey","code":3,"tests":1}`,
				`{"item":"level-share","level":"unit","code":3,"tests":4}`,
				`{"item":"deletion-candidate","test":"journeys/signup.txt","why":"same-coverage"}`,
				`"item":"deleted-test","test":"unit/app.txt","commit":"`)
			// The deleted test ends at its commit, or at its reason.
			_, after, _ := strings.Cut(text, `"item":"deleted-test","test":"unit/app.txt","commit":"`)
			if len(after) < 41 || !strings.HasPrefix(after[41:], reason) {
				t.Errorf("want the deleted test to end %s:\n%s", reason, text)
			}
		})
	}
}
