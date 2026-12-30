// Command test-report writes the recorded run that tests.measures.4 is judged by: the changed lines of code and of
// each level's tests in a window, the deletion candidates, and the tests deleted. It judges nothing.
//
//	test-report <config.json>
//
// The config is {"window_days": 30, "code": ["src"], "levels": {"unit": [":(glob)**/*_test.go"]},
// "candidates": "candidates.json"}. code and each level are git pathspecs; a level's files are no code. Changed
// lines are those added and removed by the commits of the window, merges left out. candidates.json is
// [{"test": "a", "why": "no-failure"}], the why being no-failure, same-coverage or stronger-test. A deleted test is a
// level's file a commit removed; its reason is the commit's Test-Deleted trailer.
package main

import (
	"context"
	"encoding/json/v2"
	"errors"
	"fmt"
	"io/fs"
	"maps"
	"os"
	"os/exec"
	"slices"
	"strconv"
	"strings"

	"github.com/birdtable/rulebook/checkers/test-records/internal/record"
)

type config struct {
	WindowDays int                 `json:"window_days"`
	Code       []string            `json:"code"`
	Levels     map[string][]string `json:"levels"`
	Candidates string              `json:"candidates"`
}

type report struct {
	Item       string   `json:"item"`
	WindowDays int      `json:"window_days"`
	Levels     []string `json:"levels"`
	Candidates int      `json:"candidates"`
	Deleted    int      `json:"deleted"`
}

type share struct {
	Item  string `json:"item"`
	Level string `json:"level"`
	Code  int    `json:"code"`
	Tests int    `json:"tests"`
}

type candidate struct {
	Item string `json:"item"`
	Test string `json:"test"`
	Why  string `json:"why,omitzero"`
}

type deleted struct {
	Item   string `json:"item"`
	Test   string `json:"test"`
	Commit string `json:"commit"`
	Reason string `json:"reason,omitzero"`
}

func main() {
	if err := write(context.Background(), os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, "test-report: not recorded:", err)
		os.Exit(2)
	}
}

func write(ctx context.Context, args []string) error {
	if len(args) != 1 {
		return errors.New("usage: test-report <config.json>")
	}
	text, err := os.ReadFile(args[0])
	if err != nil {
		return err
	}
	var c config
	if err := json.Unmarshal(text, &c, json.RejectUnknownMembers(true)); err != nil {
		return fmt.Errorf("%s: %w", args[0], err)
	}
	if c.WindowDays < 1 || len(c.Code) == 0 || len(c.Levels) == 0 {
		return errors.New("the config gives window_days of 1 or more, code and levels")
	}
	return record.Write(ctx, "test-report", "test-report", args, func() ([]any, error) {
		return gather(ctx, c)
	})
}

func gather(ctx context.Context, c config) ([]any, error) {
	// A shallow clone holds part of the window, and would count it as the whole.
	shallow, err := git(ctx, "rev-parse", "--is-shallow-repository")
	if err != nil {
		return nil, err
	}
	if strings.TrimSpace(shallow) != "false" {
		return nil, errors.New("the repository is shallow: check it out with its history")
	}
	since := "--since=" + strconv.Itoa(c.WindowDays) + ".days.ago"
	levels := slices.Sorted(maps.Keys(c.Levels))
	var tests []string
	for _, level := range levels {
		tests = append(tests, c.Levels[level]...)
	}
	code := slices.Clone(c.Code)
	for _, spec := range tests {
		code = append(code, ":(exclude)"+strings.TrimPrefix(spec, ":"))
	}
	codeLines, err := changed(ctx, since, code)
	if err != nil {
		return nil, err
	}
	var shares, candidates, removed []any
	for _, level := range levels {
		lines, err := changed(ctx, since, c.Levels[level])
		if err != nil {
			return nil, err
		}
		shares = append(shares, share{Item: "level-share", Level: level, Code: codeLines, Tests: lines})
	}
	if c.Candidates != "" {
		text, err := os.ReadFile(c.Candidates)
		if err != nil && !errors.Is(err, fs.ErrNotExist) {
			return nil, err
		}
		if err != nil {
			return nil, fmt.Errorf("the candidates file is not there; no candidates is an empty list: %w", err)
		}
		var held []candidate
		if err := json.Unmarshal(text, &held, json.RejectUnknownMembers(true)); err != nil {
			return nil, fmt.Errorf("%s: %w", c.Candidates, err)
		}
		for _, one := range held {
			one.Item = "deletion-candidate"
			candidates = append(candidates, one)
		}
	}
	// One record a commit, split by NUL: its id, its trailer and the files it removed.
	log, err := git(ctx, append([]string{"log", "--no-merges", "--no-renames", "--diff-filter=D", "--name-only", since,
		"--format=%x00%H%x1f%(trailers:key=Test-Deleted,valueonly,separator=%x20)%x1f", "--"}, tests...)...)
	if err != nil {
		return nil, err
	}
	for _, commit := range strings.Split(log, "\x00")[1:] {
		fields := strings.SplitN(commit, "\x1f", 3)
		if len(fields) != 3 {
			return nil, fmt.Errorf("git log answered %q", commit)
		}
		for name := range strings.Lines(fields[2]) {
			if name = strings.TrimSpace(name); name != "" {
				removed = append(removed, deleted{Item: "deleted-test", Test: name, Commit: fields[0],
					Reason: strings.TrimSpace(fields[1])})
			}
		}
	}
	items := []any{report{Item: "test-report", WindowDays: c.WindowDays, Levels: levels,
		Candidates: len(candidates), Deleted: len(removed)}}
	return slices.Concat(items, shares, candidates, removed), nil
}

// changed is the lines added and removed in the files the pathspecs name. A binary file has no lines.
func changed(ctx context.Context, since string, specs []string) (int, error) {
	log, err := git(ctx, append([]string{"log", "--no-merges", "--no-renames", "--numstat", "--format=", since, "--"}, specs...)...)
	if err != nil {
		return 0, err
	}
	total := 0
	for line := range strings.Lines(log) {
		fields := strings.Fields(line)
		if len(fields) < 3 || fields[0] == "-" {
			continue
		}
		for _, field := range fields[:2] {
			n, err := strconv.Atoi(field)
			if err != nil {
				return 0, fmt.Errorf("git log answered %q: %w", line, err)
			}
			total += n
		}
	}
	return total, nil
}

func git(ctx context.Context, args ...string) (string, error) {
	out, err := exec.CommandContext(ctx, "git", append([]string{"-c", "core.quotepath=off"}, args...)...).Output()
	if err != nil {
		return "", fmt.Errorf("git %s: %w", args[0], err)
	}
	return string(out), nil
}
