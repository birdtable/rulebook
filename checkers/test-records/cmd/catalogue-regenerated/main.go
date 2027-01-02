// Command catalogue-regenerated writes the recorded run that service.authz.2 is judged by: the committed access
// catalogue and what its generator writes now. It judges nothing.
//
//	catalogue-regenerated <config.json>
//
// The config is {"catalogue": "access.json", "list": [...], "generate": [...]}. list prints the committed catalogue's
// {"routes": [...], "public": [...]}; generate prints the catalogue as made from the code.
package main

import (
	"context"
	"errors"
	"fmt"
	"os"

	"github.com/birdtable/rulebook/checkers/test-records/internal/catalogue"
	"github.com/birdtable/rulebook/checkers/test-records/internal/command"
	"github.com/birdtable/rulebook/checkers/test-records/internal/input"
	"github.com/birdtable/rulebook/checkers/test-records/internal/record"
)

type config struct {
	catalogue.Source
	Generate []string `json:"generate"`
}

type regenerated struct {
	Item   string `json:"item"`
	Output string `json:"output"`
}

func main() {
	if err := write(context.Background(), os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, "catalogue-regenerated: not recorded:", err)
		os.Exit(2)
	}
}

func write(ctx context.Context, args []string) error {
	if len(args) != 1 {
		return errors.New("usage: catalogue-regenerated <config.json>")
	}
	c, err := input.File[config](args[0])
	if err != nil {
		return err
	}
	return record.Write(ctx, "catalogue-regenerated", "catalogue-regenerated", args, func() ([]any, error) {
		committed, err := c.Read(ctx)
		if err != nil {
			return nil, err
		}
		made, err := command.Output(ctx, c.Generate)
		if err != nil {
			return nil, err
		}
		const output = "catalogue.generated"
		return []any{
			committed,
			regenerated{Item: "regenerated", Output: output},
			record.Also{Tool: c.Generate[0], Args: c.Generate[1:], Name: output, Data: made},
		}, nil
	})
}
