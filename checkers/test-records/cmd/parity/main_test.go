package main

import (
	"context"
	"os"
	"runtime"
	"strings"
	"testing"
)

// side makes a copy of a side of the rule's pair the current folder.
func side(t *testing.T, name string) {
	t.Helper()
	if runtime.GOOS == "windows" {
		t.Skip("the pair's checks are shell scripts")
	}
	dir := t.TempDir()
	if err := os.CopyFS(dir, os.DirFS("../../testdata/rules/gates.shared.9/pairs/1/"+name)); err != nil {
		t.Fatal(err)
	}
	t.Chdir(dir)
	// The side carries the recorded run the rule is judged by; the writer here has to make its own.
	if err := os.RemoveAll(".gragas/runs"); err != nil {
		t.Fatal(err)
	}
	t.Setenv("GITHUB_ACTIONS", "")
	t.Setenv("RECORD_COMMIT", strings.Repeat("a", 40))
}

var args = []string{"parity.tsv", "plants", "checks/old.sh", "checks/new.sh"}

func TestParityWritesWhatEachCheckDidOnEachPlant(t *testing.T) {
	for name, fired := range map[string]string{"good": `"old":true,"new":true`, "bad": `"old":true,"new":false`} {
		t.Run(name, func(t *testing.T) {
			side(t, name)
			if err := write(context.Background(), args); err != nil {
				t.Fatal(err)
			}
			text, err := os.ReadFile(".gragas/runs/parity/record.jsonl")
			if err != nil {
				t.Fatal(err)
			}
			for _, want := range []string{`"items":4`, `{"item":"old-rule","id":"no-todo","to":"words/todo"}`,
				`"rule":"no-log","plant":"one",` + fired, `"rule":"no-todo","plant":"one","old":true,"new":true`} {
				if !strings.Contains(string(text), want) {
					t.Errorf("the record lacks %s:\n%s", want, text)
				}
			}
		})
	}
}

func TestACheckThatCrashedMakesNoRecord(t *testing.T) {
	side(t, "good")
	// Exit 1 with nothing on stdout is how a program that broke often ends.
	if err := os.WriteFile("checks/new.sh", []byte("#!/bin/sh\nexit 1\n"), 0o755); err != nil {
		t.Fatal(err)
	}
	err := write(context.Background(), args)
	if err == nil || !strings.Contains(err.Error(), "neither quiet nor fired") {
		t.Fatalf("got %v", err)
	}
	if _, err := os.Stat(".gragas/runs/parity"); err == nil {
		t.Error("a record was written")
	}
}
