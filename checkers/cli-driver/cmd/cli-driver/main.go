// Command cli-driver runs a built command-line program the way a rule asks about it, and records what happened:
//
//	cli-driver apply --case <case.json> --program <path> --out .gragas/runs/<name>
//
// It is run on Linux, from the project's repository, whose HEAD the record names. It exits 0 when the case is recorded
// and 2 when it is not, with the reason on stderr, also when an interrupt or SIGTERM ends it. It judges
// nothing: a program that fails a rule is recorded and exits 0.
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"strings"
	"syscall"

	_ "github.com/birdtable/go-testkit"
	"github.com/birdtable/rulebook/checkers/cli-driver/internal/casefile"
	"github.com/birdtable/rulebook/checkers/cli-driver/internal/runfile"
	"github.com/birdtable/rulebook/checkers/cli-driver/internal/steps"
)

const usage = "usage: cli-driver apply --case <case.json> --program <path> --out .gragas/runs/<name>"

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	err := drive(ctx, os.Args[1:])
	stop()
	if err != nil {
		fmt.Fprintln(os.Stderr, "cli-driver: not recorded:", err)
		os.Exit(2)
	}
}

// drive takes one case from the command line to its record.
func drive(ctx context.Context, args []string) error {
	asked, err := parse(args)
	if err != nil {
		return err
	}
	text, err := os.ReadFile(asked.casePath)
	if err != nil {
		return err
	}
	c, err := casefile.Read(text)
	if err != nil {
		return err
	}
	// The program is started from the case's own folder, so a relative path would name another file there.
	program, err := filepath.Abs(asked.program)
	if err != nil {
		return err
	}
	if err := runfile.Free(asked.out); err != nil {
		return err
	}
	tree, err := headTree(ctx, ".")
	if err != nil {
		return err
	}
	taken, err := steps.Take(ctx, program, c)
	if err != nil {
		return err
	}
	return runfile.Write(asked.out, tree, taken)
}

// options is what the command line gives.
type options struct{ casePath, program, out string }

// parse reads the command line. Every flag is needed and nothing else is taken.
func parse(args []string) (options, error) {
	if len(args) == 0 || args[0] != "apply" {
		return options{}, errors.New(usage)
	}
	var o options
	flags := flag.NewFlagSet("apply", flag.ContinueOnError)
	flags.SetOutput(io.Discard)
	flags.StringVar(&o.casePath, "case", "", "")
	flags.StringVar(&o.program, "program", "", "")
	flags.StringVar(&o.out, "out", "", "")
	if err := flags.Parse(args[1:]); err != nil {
		return options{}, fmt.Errorf("%w\n%s", err, usage)
	}
	if o.casePath == "" || o.program == "" || o.out == "" || flags.NArg() > 0 {
		return options{}, errors.New(usage)
	}
	return o, nil
}

// headTree is the id of the tree HEAD names in the repository dir lies in.
func headTree(ctx context.Context, dir string) (string, error) {
	cmd := exec.CommandContext(ctx, "git", "rev-parse", "--verify", "HEAD^{tree}")
	cmd.Dir = dir
	id, err := cmd.Output()
	if exit := (*exec.ExitError)(nil); errors.As(err, &exit) {
		return "", fmt.Errorf("HEAD's tree: %w: %s", err, strings.TrimSpace(string(exit.Stderr)))
	}
	if err != nil {
		return "", fmt.Errorf("HEAD's tree: %w", err)
	}
	return strings.TrimSpace(string(id)), nil
}
