// Command ladder writes the recorded run that tests.admission.1 is judged by: how each new or changed test came out of
// each step of the admission ladder. It judges nothing.
//
//	ladder <config.json>
//
// The config is {"seeds": [1, 2], "steps": {"build": [...], "file-order": [...], "shuffle": [...], "budget": [...],
// "repeat": [...]}, "tests": [{"test": "a", "break": [...]}]}. A step is a command; {test} in an argument stands for
// the test's name and, in shuffle, {seed} for the seed. break runs the test against the code with the behaviour it
// asserts broken, so it must fail there; a test with no break command is recorded as none. Which tests are new or
// changed is the project's word.
package main

import (
	"context"
	"encoding/json/v2"
	"errors"
	"fmt"
	"os"
	"strconv"
	"strings"

	"github.com/birdtable/rulebook/checkers/test-records/internal/command"
	"github.com/birdtable/rulebook/checkers/test-records/internal/record"
)

type config struct {
	Seeds []int               `json:"seeds"`
	Steps map[string][]string `json:"steps"`
	Tests []struct {
		Test  string   `json:"test"`
		Break []string `json:"break"`
	} `json:"tests"`
}

type admission struct {
	Item  string   `json:"item"`
	Tests []string `json:"tests"`
}

type step struct {
	Item   string `json:"item"`
	Test   string `json:"test"`
	Step   string `json:"step"`
	Seed   *int   `json:"seed,omitzero"`
	Result string `json:"result"`
}

// order is the steps of the ladder, in the order the rule gives them.
var order = []string{"build", "file-order", "shuffle", "break", "budget", "repeat"}

func main() {
	if err := write(context.Background(), os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, "ladder: not recorded:", err)
		os.Exit(2)
	}
}

func write(ctx context.Context, args []string) error {
	if len(args) != 1 {
		return errors.New("usage: ladder <config.json>")
	}
	text, err := os.ReadFile(args[0])
	if err != nil {
		return err
	}
	var c config
	if err := json.Unmarshal(text, &c, json.RejectUnknownMembers(true)); err != nil {
		return fmt.Errorf("%s: %w", args[0], err)
	}
	for name := range c.Steps {
		if name == "break" || !strings.Contains(strings.Join(order, " "), name) {
			return fmt.Errorf("steps: %q is no step a config gives", name)
		}
	}
	return record.Write(ctx, "ladder", "ladder", args, func() ([]any, error) {
		names := []string{}
		for _, t := range c.Tests {
			names = append(names, t.Test)
		}
		items := []any{admission{Item: "admission", Tests: names}}
		for _, t := range c.Tests {
			for _, name := range order {
				argv, seeds := c.Steps[name], []*int{nil}
				if name == "break" {
					argv = t.Break
					if len(argv) == 0 {
						items = append(items, step{Item: "ladder-step", Test: t.Test, Step: name, Result: "none"})
						continue
					}
				}
				// A step the config lacks is left out, and the judge says it is not checked.
				if len(argv) == 0 {
					continue
				}
				if name == "shuffle" {
					seeds = nil
					for i := range c.Seeds {
						seeds = append(seeds, &c.Seeds[i])
					}
				}
				for _, seed := range seeds {
					result, err := came(ctx, argv, t.Test, seed)
					if err != nil {
						return nil, err
					}
					items = append(items, step{Item: "ladder-step", Test: t.Test, Step: name, Seed: seed, Result: result})
				}
			}
		}
		return items, nil
	})
}

// came is how a step came out: pass where its command ended 0, else fail.
func came(ctx context.Context, argv []string, test string, seed *int) (string, error) {
	pairs := []string{"{test}", test}
	if seed != nil {
		pairs = append(pairs, "{seed}", strconv.Itoa(*seed))
	}
	replace := strings.NewReplacer(pairs...)
	filled := make([]string, len(argv))
	for i, a := range argv {
		filled[i] = replace.Replace(a)
	}
	code, err := command.Run(ctx, filled)
	if err != nil {
		return "", err
	}
	if code == 0 {
		return "pass", nil
	}
	return "fail", nil
}
