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
	if err := os.CopyFS(dir, os.DirFS("../../testdata/rules/tests.doubles.6/pairs/1/"+side)); err != nil {
		t.Fatal(err)
	}
	t.Chdir(dir)
	t.Setenv("GITHUB_ACTIONS", "")
	t.Setenv("RECORD_COMMIT", strings.Repeat("a", 40))
	for _, args := range [][]string{{"init", "-q"}, {"add", "."}, {"-c", "user.name=example",
		"-c", "user.email=example@example.invalid", "-c", "commit.gpgsign=false", "commit", "-q", "-m", "the side"}} {
		cmd := exec.Command("git", args...)
		cmd.Env = isolated(t)
		if out, err := cmd.CombinedOutput(); err != nil {
			t.Fatalf("git %v: %v: %s", args, err, out)
		}
	}
	if err := write(context.Background(), []string{"fixtures.json"}); err != nil {
		t.Fatal(err)
	}
	text, err := os.ReadFile(".gragas/runs/fixtures/record.jsonl")
	if err != nil {
		t.Fatal(err)
	}
	return string(text)
}

func TestFixturesWritesEachGoldenAsCommittedAndAsRegenerated(t *testing.T) {
	for side, same := range map[string]bool{"good": true, "bad": false} {
		t.Run(side, func(t *testing.T) {
			text := taken(t, side)
			for _, want := range []string{`{"item":"fixture-set","members":1,"platforms":["linux"]}`, `"used":true`,
				`{"item":"sampled-member","type":"Result","member":"ok","sampled":true}`,
				`{"item":"changed-answer","answer":"refused","tests":"fail"}`} {
				if !strings.Contains(text, want) {
					t.Errorf("the record lacks %s:\n%s", want, text)
				}
			}
			_, after, _ := strings.Cut(text, `"item":"golden","path":"golden/total.txt","digest":"`)
			committed, rest, _ := strings.Cut(after, `","now":"`)
			now, _, _ := strings.Cut(rest, `"`)
			if committed == "" || now == "" || (committed == now) != same {
				t.Errorf("committed %q, regenerated %q:\n%s", committed, now, text)
			}
			// What the writer changed is put back.
			for file, want := range map[string]string{"answer.txt": "7\n", "golden/total.txt": map[bool]string{true: "total 7\n", false: "total 6\n"}[same]} {
				if held, err := os.ReadFile(file); err != nil || string(held) != want {
					t.Errorf("%s holds %q, %v", file, held, err)
				}
			}
		})
	}
}
