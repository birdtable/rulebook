// Command twice-delivered writes the recorded run that service.consumers.1 is judged by: what a consumer's state was
// before a message, after it, and after the same message again. It judges nothing.
//
//	twice-delivered <config.json>
//
// The config is {"message": "message.json", "deliver": [...], "state": [...], "taken": [...]}. deliver is run with the
// message file after its own arguments; state prints what the consumer holds; taken prints how often it took the
// message, a number.
package main

import (
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"os"
	"slices"

	"github.com/birdtable/rulebook/checkers/test-records/internal/command"
	"github.com/birdtable/rulebook/checkers/test-records/internal/input"
	"github.com/birdtable/rulebook/checkers/test-records/internal/record"
)

type config struct {
	Message string   `json:"message"`
	Deliver []string `json:"deliver"`
	State   []string `json:"state"`
	Taken   []string `json:"taken"`
}

type held struct {
	Item  string `json:"item"`
	State string `json:"state"`
}

type delivery struct {
	held
	Message string `json:"message"`
	Taken   int    `json:"taken"`
}

func (c config) state(ctx context.Context) (string, error) {
	said, err := command.Output(ctx, c.State)
	return fmt.Sprintf("sha256:%x", sha256.Sum256(said)), err
}

func main() {
	if err := write(context.Background(), os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, "twice-delivered: not recorded:", err)
		os.Exit(2)
	}
}

func write(ctx context.Context, args []string) error {
	if len(args) != 1 {
		return errors.New("usage: twice-delivered <config.json>")
	}
	c, err := input.File[config](args[0])
	if err != nil {
		return err
	}
	return record.Write(ctx, "twice-delivered", "twice-delivered", args, func() ([]any, error) {
		message, err := os.ReadFile(c.Message)
		if err != nil {
			return nil, err
		}
		id := fmt.Sprintf("sha256:%x", sha256.Sum256(message))
		state, err := c.state(ctx)
		if err != nil {
			return nil, err
		}
		items := []any{held{Item: "before", State: state}}
		for _, name := range []string{"first", "second"} {
			if _, err := command.Output(ctx, append(slices.Clone(c.Deliver), c.Message)); err != nil {
				return nil, err
			}
			taken, err := input.Answer[int](ctx, c.Taken)
			if err != nil {
				return nil, err
			}
			if state, err = c.state(ctx); err != nil {
				return nil, err
			}
			items = append(items, delivery{held: held{Item: name, State: state}, Message: id, Taken: taken})
		}
		return items, nil
	})
}
