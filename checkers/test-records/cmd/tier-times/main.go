// Command tier-times writes the recorded run that tests.measures.1 is judged by: each tier's wall time with the load
// beside it, and whether each release's times were measured. It judges nothing.
//
//	tier-times <config.json>
//
// The config is {"tiers": {"<tier>": ["<program>", ...]}, "releases": {"<tag>": "<its times file>"}}. A release is
// measured where its file is there. TIER_TIMES_BY says what started the run: run (the default), release or timer.
// The CPU time is that of the tier's processes, and the load average is read on Linux. On Windows neither is written,
// as the system gives the started process's own time alone.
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
	"runtime"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/birdtable/rulebook/checkers/test-records/internal/record"
)

type config struct {
	Tiers    map[string][]string `json:"tiers"`
	Releases map[string]string   `json:"releases"`
}

type tierTime struct {
	Item      string `json:"item"`
	Tier      string `json:"tier"`
	Millis    int64  `json:"millis"`
	Load      *int   `json:"load,omitzero"`
	CPUMillis *int64 `json:"cpu_millis,omitzero"`
	By        string `json:"by"`
}

type release struct {
	Item     string `json:"item"`
	Tag      string `json:"tag"`
	Measured bool   `json:"measured"`
}

func main() {
	if err := write(context.Background(), os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, "tier-times: not recorded:", err)
		os.Exit(2)
	}
}

func write(ctx context.Context, args []string) error {
	if len(args) != 1 {
		return errors.New("usage: tier-times <config.json>")
	}
	text, err := os.ReadFile(args[0])
	if err != nil {
		return err
	}
	var c config
	if err := json.Unmarshal(text, &c, json.RejectUnknownMembers(true)); err != nil {
		return fmt.Errorf("%s: %w", args[0], err)
	}
	by := os.Getenv("TIER_TIMES_BY")
	if by == "" {
		by = "run"
	}
	return record.Write(ctx, "tier-times", "tier-times", args, func() ([]any, error) {
		var items []any
		for _, tier := range slices.Sorted(maps.Keys(c.Tiers)) {
			taken, err := timed(ctx, tier, c.Tiers[tier])
			if err != nil {
				return nil, err
			}
			taken.By = by
			items = append(items, taken)
		}
		for _, tag := range slices.Sorted(maps.Keys(c.Releases)) {
			_, err := os.Stat(c.Releases[tag])
			if err != nil && !errors.Is(err, fs.ErrNotExist) {
				return nil, err
			}
			items = append(items, release{Item: "measured-release", Tag: tag, Measured: err == nil})
		}
		return items, nil
	})
}

func timed(ctx context.Context, tier string, command []string) (tierTime, error) {
	if len(command) == 0 {
		return tierTime{}, fmt.Errorf("the %s tier has no command", tier)
	}
	cmd := exec.CommandContext(ctx, command[0], command[1:]...)
	cmd.Stdout, cmd.Stderr = os.Stderr, os.Stderr
	began := time.Now()
	if err := cmd.Run(); err != nil {
		return tierTime{}, fmt.Errorf("the %s tier failed, and a failed run is not timed: %w", tier, err)
	}
	taken := tierTime{Item: "tier-time", Tier: tier, Millis: time.Since(began).Milliseconds()}
	if runtime.GOOS != "windows" {
		cpu := (cmd.ProcessState.UserTime() + cmd.ProcessState.SystemTime()).Milliseconds()
		taken.CPUMillis = &cpu
	}
	if runtime.GOOS == "linux" {
		load, err := loadAverage()
		if err != nil {
			return tierTime{}, err
		}
		taken.Load = &load
	}
	return taken, nil
}

// loadAverage is the load of the last minute, times 100.
func loadAverage() (int, error) {
	text, err := os.ReadFile("/proc/loadavg")
	if err != nil {
		return 0, err
	}
	last, _, _ := strings.Cut(string(text), " ")
	load, err := strconv.ParseFloat(last, 64)
	if err != nil {
		return 0, fmt.Errorf("/proc/loadavg: %w", err)
	}
	return int(load*100 + 0.5), nil
}
