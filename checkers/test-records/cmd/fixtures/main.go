// Command fixtures writes the recorded run that tests.doubles.6 is judged by: each golden file as committed and as
// regenerated, the members of each type and which were sampled, each platform's set, and whether the tests notice a
// changed answer. It judges nothing.
//
//	fixtures <config.json>
//
// The config is {"tests": [...], "used": "used.txt", "members": "members.json", "regenerate": [...],
// "goldens": ["testdata/a.golden"], "platforms": {"linux": {"recorded": "a", "now": "b"}},
// "answers": [{"answer": "refused", "file": "fixtures/a.json", "with": "changed/a.json"}]}.
// tests runs the tests, which leave in used the goldens they read, one a line, and in members
// [{"type": "Result", "member": "refused", "sampled": true}]. regenerate writes the goldens again; the files are put
// back afterwards. Each answer is put in place of its file, the tests are run, and the file is put back.
package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json/v2"
	"errors"
	"fmt"
	"io/fs"
	"maps"
	"os"
	"os/exec"
	"slices"
	"strings"

	"github.com/birdtable/rulebook/checkers/test-records/internal/command"
	"github.com/birdtable/rulebook/checkers/test-records/internal/record"
)

type config struct {
	Tests      []string `json:"tests"`
	Used       string   `json:"used"`
	Members    string   `json:"members"`
	Regenerate []string `json:"regenerate"`
	Goldens    []string `json:"goldens"`
	Platforms  map[string]struct {
		Recorded string `json:"recorded"`
		Now      string `json:"now"`
	} `json:"platforms"`
	Answers []struct {
		Answer string `json:"answer"`
		File   string `json:"file"`
		With   string `json:"with"`
	} `json:"answers"`
}

type set struct {
	Item      string   `json:"item"`
	Members   int      `json:"members"`
	Platforms []string `json:"platforms"`
}

type golden struct {
	Item   string `json:"item"`
	Path   string `json:"path"`
	Digest string `json:"digest"`
	Now    string `json:"now"`
	Used   bool   `json:"used"`
}

type member struct {
	Item    string `json:"item"`
	Type    string `json:"type"`
	Member  string `json:"member"`
	Sampled bool   `json:"sampled"`
}

type platform struct {
	Item     string `json:"item"`
	Platform string `json:"platform"`
	Digest   string `json:"digest,omitzero"`
	Now      string `json:"now,omitzero"`
}

type answer struct {
	Item   string `json:"item"`
	Answer string `json:"answer"`
	Tests  string `json:"tests"`
}

func main() {
	if err := write(context.Background(), os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, "fixtures: not recorded:", err)
		os.Exit(2)
	}
}

func write(ctx context.Context, args []string) error {
	if len(args) != 1 {
		return errors.New("usage: fixtures <config.json>")
	}
	text, err := os.ReadFile(args[0])
	if err != nil {
		return err
	}
	var c config
	if err := json.Unmarshal(text, &c, json.RejectUnknownMembers(true)); err != nil {
		return fmt.Errorf("%s: %w", args[0], err)
	}
	return record.Write(ctx, "fixtures", "fixtures", args, func() ([]any, error) {
		return gather(ctx, c)
	})
}

func gather(ctx context.Context, c config) ([]any, error) {
	used, members, err := sampled(ctx, c)
	if err != nil {
		return nil, err
	}
	platforms := slices.Sorted(maps.Keys(c.Platforms))
	items := []any{set{Item: "fixture-set", Members: len(members), Platforms: platforms}}
	goldens, err := regenerated(ctx, c, used)
	if err != nil {
		return nil, err
	}
	items = append(items, goldens...)
	for _, m := range members {
		m.Item = "sampled-member"
		items = append(items, m)
	}
	for _, name := range platforms {
		one := platform{Item: "platform-set", Platform: name}
		if one.Digest, err = digestOf(c.Platforms[name].Recorded); err != nil {
			return nil, err
		}
		if one.Now, err = digestOf(c.Platforms[name].Now); err != nil {
			return nil, err
		}
		items = append(items, one)
	}
	for _, a := range c.Answers {
		tests, err := changed(ctx, c.Tests, a.File, a.With)
		if err != nil {
			return nil, fmt.Errorf("the answer %s: %w", a.Answer, err)
		}
		items = append(items, answer{Item: "changed-answer", Answer: a.Answer, Tests: tests})
	}
	return items, nil
}

// sampled runs the tests and reads what they used and sampled. A failed run says nothing of either.
func sampled(ctx context.Context, c config) (used []string, members []member, err error) {
	for _, left := range []string{c.Used, c.Members} {
		if err := os.Remove(left); err != nil && !errors.Is(err, fs.ErrNotExist) {
			return nil, nil, err
		}
	}
	code, err := command.Run(ctx, c.Tests)
	if err != nil {
		return nil, nil, err
	}
	if code != 0 {
		return nil, nil, fmt.Errorf("the tests ended with %d", code)
	}
	text, err := os.ReadFile(c.Used)
	if err != nil {
		return nil, nil, err
	}
	for line := range strings.Lines(string(text)) {
		used = append(used, strings.TrimRight(line, "\r\n"))
	}
	text, err = os.ReadFile(c.Members)
	if err != nil {
		return nil, nil, err
	}
	if err := json.Unmarshal(text, &members, json.RejectUnknownMembers(true)); err != nil {
		return nil, nil, fmt.Errorf("%s: %w", c.Members, err)
	}
	return used, members, nil
}

// regenerated is each golden with the digest of HEAD's file and of what regenerating wrote.
func regenerated(ctx context.Context, c config, used []string) (items []any, err error) {
	var back []func() error
	defer func() {
		for _, restore := range back {
			err = errors.Join(err, restore())
		}
	}()
	for _, path := range c.Goldens {
		restore, err := kept(path)
		if err != nil {
			return nil, err
		}
		back = append(back, restore)
	}
	code, err := command.Run(ctx, c.Regenerate)
	if err != nil {
		return nil, err
	}
	if code != 0 {
		return nil, fmt.Errorf("regenerating ended with %d", code)
	}
	for _, path := range c.Goldens {
		committed, err := exec.CommandContext(ctx, "git", "cat-file", "blob", "HEAD:./"+path).Output()
		if err != nil {
			return nil, fmt.Errorf("HEAD holds no %s: %w", path, err)
		}
		now, err := digestOf(path)
		if err != nil {
			return nil, err
		}
		if now == "" {
			return nil, fmt.Errorf("regenerating left no %s", path)
		}
		items = append(items, golden{Item: "golden", Path: path, Digest: digest(committed), Now: now,
			Used: slices.Contains(used, path)})
	}
	return items, nil
}

// changed puts with in place of file, runs the tests and puts the file back.
func changed(ctx context.Context, tests []string, file, with string) (result string, err error) {
	other, err := os.ReadFile(with)
	if err != nil {
		return "", err
	}
	restore, err := kept(file)
	if err != nil {
		return "", err
	}
	defer func() { err = errors.Join(err, restore()) }()
	if err := os.WriteFile(file, other, 0o644); err != nil {
		return "", err
	}
	code, err := command.Run(ctx, tests)
	if err != nil {
		return "", err
	}
	if code == 0 {
		return "pass", nil
	}
	return "fail", nil
}

// kept answers how to put path back as it is now.
func kept(path string) (func() error, error) {
	text, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	return func() error { return os.WriteFile(path, text, 0o644) }, nil
}

func digest(text []byte) string {
	sum := sha256.Sum256(text)
	return "sha256:" + hex.EncodeToString(sum[:])
}

// digestOf is the digest of the file at path, or nothing where there is none.
func digestOf(path string) (string, error) {
	text, err := os.ReadFile(path)
	if errors.Is(err, fs.ErrNotExist) {
		return "", nil
	}
	if err != nil {
		return "", err
	}
	return digest(text), nil
}
