// Command oracle writes the recorded run that tests.selection.10 is judged by: the digest of the selector as it is
// now, and what the last judging of it by the oracle counted. It judges nothing.
//
//	oracle <judged.json> <selector file>...
//
// judged.json is what the project's oracle wrote: {"judged": "sha256:...", "corpus": 12, "misses": 0}. The digest of
// the selector, its map and its rules is the SHA-256 of what `sha256sum <files>` prints, so the oracle can say the
// same.
package main

import (
	"context"
	"crypto/sha256"
	"encoding/json/v2"
	"errors"
	"fmt"
	"os"
	"strings"

	"github.com/birdtable/rulebook/checkers/test-records/internal/record"
)

type judged struct {
	Judged *string `json:"judged"`
	Corpus *int    `json:"corpus"`
	Misses *int    `json:"misses"`
}

type oracle struct {
	Item     string `json:"item"`
	Selector string `json:"selector"`
	Judged   string `json:"judged"`
	Corpus   int    `json:"corpus"`
	Misses   int    `json:"misses"`
}

func digest(files []string) (string, error) {
	var sums strings.Builder
	for _, name := range files {
		data, err := os.ReadFile(name)
		if err != nil {
			return "", err
		}
		fmt.Fprintf(&sums, "%x  %s\n", sha256.Sum256(data), name)
	}
	return fmt.Sprintf("sha256:%x", sha256.Sum256([]byte(sums.String()))), nil
}

func main() {
	if err := write(context.Background(), os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, "oracle: not recorded:", err)
		os.Exit(2)
	}
}

func write(ctx context.Context, args []string) error {
	if len(args) < 2 {
		return errors.New("usage: oracle <judged.json> <selector file> [<selector file>...]")
	}
	text, err := os.ReadFile(args[0])
	if err != nil {
		return err
	}
	var j judged
	if err := json.Unmarshal(text, &j, json.RejectUnknownMembers(true)); err != nil {
		return fmt.Errorf("%s: %w", args[0], err)
	}
	if j.Judged == nil || j.Corpus == nil || j.Misses == nil {
		return fmt.Errorf("%s gives judged, corpus and misses", args[0])
	}
	return record.Write(ctx, "oracle", "oracle", args, func() ([]any, error) {
		now, err := digest(args[1:])
		if err != nil {
			return nil, err
		}
		return []any{oracle{Item: "oracle", Selector: now, Judged: *j.Judged, Corpus: *j.Corpus, Misses: *j.Misses}}, nil
	})
}
