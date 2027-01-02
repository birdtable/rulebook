// Package input reads what a project gives a writer: a config file, and what a command of its own answers.
package input

import (
	"context"
	"encoding/json/v2"
	"fmt"
	"os"

	"github.com/birdtable/rulebook/checkers/test-records/internal/command"
)

// File reads the JSON file at path as a T. A member T does not have is an error.
func File[T any](path string) (T, error) {
	var out T
	text, err := os.ReadFile(path)
	if err != nil {
		return out, err
	}
	if err := json.Unmarshal(text, &out, json.RejectUnknownMembers(true)); err != nil {
		return out, fmt.Errorf("%s: %w", path, err)
	}
	return out, nil
}

// Answer runs argv and reads what it printed as a T. A member T does not have is an error.
func Answer[T any](ctx context.Context, argv []string) (T, error) {
	var out T
	said, err := command.Output(ctx, argv)
	if err != nil {
		return out, err
	}
	if err := json.Unmarshal(said, &out, json.RejectUnknownMembers(true)); err != nil {
		return out, fmt.Errorf("%q: %w", argv, err)
	}
	return out, nil
}
