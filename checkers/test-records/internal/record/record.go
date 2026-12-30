// Package record writes a recorded run for gragas to judge: .gragas/runs/<name>/record.jsonl and its run.json,
// below the current folder.
package record

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json/v2"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strconv"
	"strings"
	"time"
)

const version = "1.0.0"

var digits = regexp.MustCompile(`^[0-9]+$`)

// first is line 1 of a record, and the run's word on itself.
type first struct {
	Form   int    `json:"form"`
	Items  int    `json:"items"`
	Kind   string `json:"kind"`
	ID     string `json:"id"`
	Commit string `json:"commit"`
	Began  string `json:"began"`
	Ended  string `json:"ended"`
	Result string `json:"result"`
	Where  where  `json:"where"`
}

type where struct {
	Host     string `json:"host"`
	Workflow string `json:"workflow,omitzero"`
	Run      int    `json:"run,omitzero"`
	Attempt  int    `json:"attempt,omitzero"`
	Job      string `json:"job,omitzero"`
}

type run struct {
	Format   int       `json:"format"`
	Tree     string    `json:"tree,omitzero"`
	OS       string    `json:"os"`
	Commands []command `json:"commands"`
}

type command struct {
	Tool    string            `json:"tool"`
	Version string            `json:"version"`
	Args    []string          `json:"args"`
	Exit    int               `json:"exit"`
	Env     map[string]string `json:"env"`
	Outputs []output          `json:"outputs"`
}

type output struct {
	Name   string `json:"name"`
	Size   int    `json:"size"`
	SHA256 string `json:"sha256"`
}

// Also is a command of the project that ran beside the writer and ended with 0, and the output of it that an item
// names. collect answers it among the items; it stands in run.json and the run's folder, not in the record.
type Also struct {
	Tool string
	Args []string
	Name string
	Data []byte
}

// Write runs collect, which answers the record's items, and writes the run of the program tool under name.
//
// On GitHub Actions the job passes RECORD_JOB: ${{ job.check_run_id }}, since a record names a job by that number and
// never by its shown name. RECORD_COMMIT names the commit where the folder is no repository.
func Write(ctx context.Context, name, tool string, args []string, collect func() ([]any, error)) error {
	at, err := place()
	if err != nil {
		return err
	}
	commit := os.Getenv("RECORD_COMMIT")
	if commit == "" {
		if commit, err = git(ctx, "HEAD"); err != nil {
			return err
		}
	}
	// The tree is said where there is one.
	tree, _ := git(ctx, "HEAD^{tree}")
	began := now()
	items, err := collect()
	if err != nil {
		return err
	}
	items, also := apart(items)
	var text bytes.Buffer
	lines := append([]any{first{Form: 1, Items: len(items), Kind: "test", ID: name, Commit: commit,
		Began: began, Ended: now(), Result: "pass", Where: at}}, items...)
	for _, line := range lines {
		encoded, err := json.Marshal(line, json.Deterministic(true))
		if err != nil {
			return err
		}
		text.Write(encoded)
		text.WriteByte('\n')
	}
	commands := []command{ran(tool, version, args, "record.jsonl", text.Bytes())}
	for _, a := range also {
		commands = append(commands, ran(a.Tool, "unknown", a.Args, a.Name, a.Data))
	}
	whole, err := json.Marshal(run{Format: 2, Tree: tree, OS: runtime.GOOS, Commands: commands}, json.Deterministic(true))
	if err != nil {
		return err
	}
	dir := filepath.Join(".gragas", "runs", name)
	if err := os.RemoveAll(dir); err != nil {
		return err
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	for _, a := range also {
		if err := os.WriteFile(filepath.Join(dir, a.Name), a.Data, 0o644); err != nil {
			return err
		}
	}
	return errors.Join(
		os.WriteFile(filepath.Join(dir, "record.jsonl"), text.Bytes(), 0o644),
		os.WriteFile(filepath.Join(dir, "run.json"), append(whole, '\n'), 0o644),
	)
}

// Tree is HEAD's tree, the one a record's items name.
func Tree(ctx context.Context) (string, error) { return git(ctx, "HEAD^{tree}") }

func ran(tool, of string, args []string, name string, data []byte) command {
	sum := sha256.Sum256(data)
	return command{Tool: tool, Version: of, Args: args, Env: map[string]string{},
		Outputs: []output{{Name: name, Size: len(data), SHA256: hex.EncodeToString(sum[:])}}}
}

// apart is the items of the record, and the commands that ran beside the writer.
func apart(all []any) (items []any, also []Also) {
	for _, one := range all {
		if a, ok := one.(Also); ok {
			also = append(also, a)
			continue
		}
		items = append(items, one)
	}
	return items, also
}

func now() string { return time.Now().UTC().Format("2006-01-02T15:04:05Z") }

func place() (where, error) {
	if os.Getenv("GITHUB_ACTIONS") != "true" {
		return where{Host: "local"}, nil
	}
	job := os.Getenv("RECORD_JOB")
	if !digits.MatchString(job) {
		return where{}, errors.New("RECORD_JOB is the job's check run number")
	}
	number, err := strconv.Atoi(os.Getenv("GITHUB_RUN_ID"))
	if err != nil {
		return where{}, fmt.Errorf("GITHUB_RUN_ID: %w", err)
	}
	attempt, err := strconv.Atoi(os.Getenv("GITHUB_RUN_ATTEMPT"))
	if err != nil {
		return where{}, fmt.Errorf("GITHUB_RUN_ATTEMPT: %w", err)
	}
	// GITHUB_WORKFLOW_REF is <owner>/<repository>/<file>@<ref>: the record takes the file alone.
	parts := strings.SplitN(os.Getenv("GITHUB_WORKFLOW_REF"), "/", 3)
	if len(parts) != 3 {
		return where{}, errors.New("GITHUB_WORKFLOW_REF names no workflow file")
	}
	file, _, _ := strings.Cut(parts[2], "@")
	return where{Host: "hosted", Workflow: file, Run: number, Attempt: attempt, Job: job}, nil
}

func git(ctx context.Context, what string) (string, error) {
	id, err := exec.CommandContext(ctx, "git", "rev-parse", "--verify", what).Output()
	if err != nil {
		return "", fmt.Errorf("git rev-parse %s: %w", what, err)
	}
	return strings.TrimSpace(string(id)), nil
}
