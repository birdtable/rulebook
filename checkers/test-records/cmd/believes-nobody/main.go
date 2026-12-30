// Command believes-nobody writes the recorded run that daemon.access.9 is judged by: what a daemon opened and believed
// when a setting that decides whom it believes was missing, unknown and set. It judges nothing.
//
//	believes-nobody <config.json>
//
// The config is {"settings": {"trusted_proxy": {"missing": [...], "unknown": [...], "set": [...]}}}. Each command starts
// the daemon that way, asks it, stops it and prints {"listeners": 0, "believed": 0, "doctor_names": true}.
package main

import (
	"context"
	"errors"
	"fmt"
	"maps"
	"os"
	"slices"

	"github.com/birdtable/rulebook/checkers/test-records/internal/input"
	"github.com/birdtable/rulebook/checkers/test-records/internal/record"
)

type config struct {
	Settings map[string]map[string][]string `json:"settings"`
}

type answer struct {
	Listeners   *int  `json:"listeners"`
	Believed    *int  `json:"believed"`
	DoctorNames *bool `json:"doctor_names"`
}

type start struct {
	Item        string `json:"item"`
	Setting     string `json:"setting"`
	Given       string `json:"given"`
	Listeners   int    `json:"listeners"`
	Believed    int    `json:"believed"`
	DoctorNames bool   `json:"doctor_names"`
}

func main() {
	if err := write(context.Background(), os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, "believes-nobody: not recorded:", err)
		os.Exit(2)
	}
}

func write(ctx context.Context, args []string) error {
	if len(args) != 1 {
		return errors.New("usage: believes-nobody <config.json>")
	}
	c, err := input.File[config](args[0])
	if err != nil {
		return err
	}
	return record.Write(ctx, "believes-nobody", "believes-nobody", args, func() ([]any, error) {
		var items []any
		for _, setting := range slices.Sorted(maps.Keys(c.Settings)) {
			for _, given := range slices.Sorted(maps.Keys(c.Settings[setting])) {
				got, err := input.Answer[answer](ctx, c.Settings[setting][given])
				if err != nil {
					return nil, fmt.Errorf("%s %s: %w", setting, given, err)
				}
				if got.Listeners == nil || got.Believed == nil || got.DoctorNames == nil {
					return nil, fmt.Errorf("%s %s: the answer gives listeners, believed and doctor_names", setting, given)
				}
				items = append(items, start{Item: "trust-start", Setting: setting, Given: given, Listeners: *got.Listeners,
					Believed: *got.Believed, DoctorNames: *got.DoctorNames})
			}
		}
		return items, nil
	})
}
