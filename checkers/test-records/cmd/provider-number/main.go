// Command provider-number writes the recorded run that daemon.lifecycle.7 is judged by: what a reader of a provider did
// at setup and in doctor when the provider's API number was not its own. It judges nothing.
//
//	provider-number <config.json>
//
// The config is {"cases": [[...], [...]]}. Each command sets a provider with another number before the reader, runs
// setup or doctor and prints {"at": "setup", "mine": 2, "theirs": 1, "drawn": 0, "names": "provider",
// "deploy_line": false}. names is the side the reader says to update: reader, provider or none.
package main

import (
	"context"
	"errors"
	"fmt"
	"os"

	"github.com/birdtable/rulebook/checkers/test-records/internal/input"
	"github.com/birdtable/rulebook/checkers/test-records/internal/record"
)

type config struct {
	Cases [][]string `json:"cases"`
}

type answer struct {
	At         *string `json:"at"`
	Mine       *int    `json:"mine"`
	Theirs     *int    `json:"theirs"`
	Drawn      *int    `json:"drawn"`
	Names      *string `json:"names"`
	DeployLine *bool   `json:"deploy_line"`
}

type asked struct {
	Item       string `json:"item"`
	At         string `json:"at"`
	Mine       int    `json:"mine"`
	Theirs     int    `json:"theirs"`
	Drawn      int    `json:"drawn"`
	Names      string `json:"names"`
	DeployLine bool   `json:"deploy_line"`
}

func main() {
	if err := write(context.Background(), os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, "provider-number: not recorded:", err)
		os.Exit(2)
	}
}

func write(ctx context.Context, args []string) error {
	if len(args) != 1 {
		return errors.New("usage: provider-number <config.json>")
	}
	c, err := input.File[config](args[0])
	if err != nil {
		return err
	}
	return record.Write(ctx, "provider-number", "provider-number", args, func() ([]any, error) {
		var items []any
		for i, argv := range c.Cases {
			got, err := input.Answer[answer](ctx, argv)
			if err != nil {
				return nil, fmt.Errorf("case %d: %w", i+1, err)
			}
			if got.At == nil || got.Mine == nil || got.Theirs == nil || got.Drawn == nil || got.Names == nil ||
				got.DeployLine == nil {
				return nil, fmt.Errorf("case %d: the answer gives at, mine, theirs, drawn, names and deploy_line", i+1)
			}
			items = append(items, asked{Item: "provider-asked", At: *got.At, Mine: *got.Mine, Theirs: *got.Theirs,
				Drawn: *got.Drawn, Names: *got.Names, DeployLine: *got.DeployLine})
		}
		return items, nil
	})
}
