// Command release-verdict writes the recorded run that tests.selection.13 is judged by: whether the release ran in
// full, and the verdict it stands on if not. It judges nothing.
//
//	release-verdict <release.json> <verdict.json> [<plan file>]
//
// release.json is {"tag": "v1.2.0", "full": false}. verdict.json is the verdict the release found, {"tree": "<git
// tree>", "full": true}; a file that is not there is no verdict. The plan file is the scoped plan since the last tag.
// The released tree is HEAD's.
package main

import (
	"context"
	"crypto/sha256"
	"encoding/json/v2"
	"errors"
	"fmt"
	"io/fs"
	"os"

	"github.com/birdtable/rulebook/checkers/test-records/internal/record"
)

type release struct {
	Item        string `json:"item"`
	Tag         string `json:"tag"`
	Full        bool   `json:"full"`
	Tree        string `json:"tree"`
	Plan        string `json:"plan,omitzero"`
	VerdictTree string `json:"verdict_tree,omitzero"`
	VerdictFull *bool  `json:"verdict_full,omitzero"`
}

func main() {
	if err := write(context.Background(), os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, "release-verdict: not recorded:", err)
		os.Exit(2)
	}
}

func write(ctx context.Context, args []string) error {
	if len(args) < 2 || len(args) > 3 {
		return errors.New("usage: release-verdict <release.json> <verdict.json> [<plan file>]")
	}
	text, err := os.ReadFile(args[0])
	if err != nil {
		return err
	}
	var r struct {
		Tag  string `json:"tag"`
		Full bool   `json:"full"`
	}
	if err := json.Unmarshal(text, &r, json.RejectUnknownMembers(true)); err != nil {
		return fmt.Errorf("%s: %w", args[0], err)
	}
	return record.Write(ctx, "release-verdict", "release-verdict", args, func() ([]any, error) {
		tree, err := record.Tree(ctx)
		if err != nil {
			return nil, err
		}
		got := release{Item: "release", Tag: r.Tag, Full: r.Full, Tree: tree}
		found, err := os.ReadFile(args[1])
		switch {
		case errors.Is(err, fs.ErrNotExist):
		case err != nil:
			return nil, err
		default:
			var v struct {
				Tree string `json:"tree"`
				Full bool   `json:"full"`
			}
			if err := json.Unmarshal(found, &v, json.RejectUnknownMembers(true)); err != nil {
				return nil, fmt.Errorf("%s: %w", args[1], err)
			}
			got.VerdictTree, got.VerdictFull = v.Tree, &v.Full
		}
		if len(args) == 3 {
			plan, err := os.ReadFile(args[2])
			if err != nil {
				return nil, err
			}
			got.Plan = fmt.Sprintf("sha256:%x", sha256.Sum256(plan))
		}
		return []any{got}, nil
	})
}
