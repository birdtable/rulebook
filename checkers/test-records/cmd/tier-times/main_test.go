package main

import (
	"context"
	"os"
	"runtime"
	"strings"
	"testing"
)

func side(t *testing.T, name string) {
	t.Helper()
	if runtime.GOOS == "windows" {
		t.Skip("the pair's tier is a shell script")
	}
	dir := t.TempDir()
	if err := os.CopyFS(dir, os.DirFS("../../testdata/rules/tests.measures.1/pairs/1/"+name)); err != nil {
		t.Fatal(err)
	}
	t.Chdir(dir)
	t.Setenv("GITHUB_ACTIONS", "")
	t.Setenv("RECORD_COMMIT", strings.Repeat("a", 40))
}

func taken(t *testing.T) string {
	t.Helper()
	if err := write(context.Background(), []string{"tiers.json"}); err != nil {
		t.Fatal(err)
	}
	text, err := os.ReadFile(".gragas/runs/tier-times/record.jsonl")
	if err != nil {
		t.Fatal(err)
	}
	return string(text)
}

func TestTierTimesWritesEachTierAndEachRelease(t *testing.T) {
	for name, measured := range map[string]string{"good": "true", "bad": "false"} {
		t.Run(name, func(t *testing.T) {
			side(t, name)
			text := taken(t)
			for _, want := range []string{`"item":"tier-time","tier":"fast","millis":`, `"cpu_millis":`, `"by":"run"`,
				`"tag":"v1.0.0","measured":true`, `"tag":"v1.1.0","measured":` + measured} {
				if !strings.Contains(text, want) {
					t.Errorf("the record lacks %s:\n%s", want, text)
				}
			}
		})
	}
}

func TestAHostedRecordNamesItsJobByTheCheckRunNumber(t *testing.T) {
	side(t, "good")
	for name, value := range map[string]string{"GITHUB_ACTIONS": "true", "GITHUB_RUN_ID": "7", "GITHUB_RUN_ATTEMPT": "1",
		"GITHUB_WORKFLOW_REF": "o/r/.github/workflows/ci.yml@refs/heads/main", "RECORD_JOB": "records"} {
		t.Setenv(name, value)
	}
	if err := write(context.Background(), []string{"tiers.json"}); err == nil {
		t.Fatal("a job named by its shown name was recorded")
	}
	t.Setenv("RECORD_JOB", "42")
	want := `"where":{"host":"hosted","workflow":".github/workflows/ci.yml","run":7,"attempt":1,"job":"42"}`
	if text := taken(t); !strings.Contains(text, want) {
		t.Errorf("the record lacks %s:\n%s", want, text)
	}
}
