package steps_test

import (
	"encoding/json/v2"
	"slices"
	"strings"
	"testing"

	"github.com/birdtable/rulebook/checkers/cli-driver/internal/steps"
)

// keptBy is what a judge would read in the seven steps of a case for each rule, in the part such a run can show.
var keptBy = map[string]func(at []steps.Step) bool{
	"cli.commands.1": func(at []steps.Step) bool {
		return slices.Equal(lines(at[1]), lines(at[3])) && strings.Contains(string(at[2].Stdout), "shelf keep --apply")
	},
	"cli.commands.3": func(at []steps.Step) bool {
		return at[4].Exit == 5 && at[6].Exit == 5 && strings.Contains(string(at[4].Stderr), "--confirm shelf.txt") &&
			slices.Equal(lines(at[1]), lines(at[7]))
	},
	"cli.commands.4": func(at []steps.Step) bool {
		before, after := lines(at[1]), lines(at[5])
		for _, line := range after {
			if _, path, _ := strings.Cut(line, "  "); !slices.Contains(before, line) && !strings.HasPrefix(path, "./work/") {
				return false
			}
		}
		return !slices.Equal(before, after)
	},
	"cli.commands.8": func(at []steps.Step) bool {
		out := string(at[2].Stdout)
		for _, part := range []string{"usage: ", "\nflags:\n", "\nexamples:\n", "\nwrites: "} {
			if !strings.Contains(out, part) {
				return false
			}
		}
		return !strings.HasPrefix(out, "usage: ") && strings.Count(out, "\n  shelf keep") == 2
	},
	"cli.commands.10": func(at []steps.Step) bool {
		return at[2].Exit == 2 && len(at[2].Stdout) == 0 && strings.Contains(string(at[2].Stderr), "run: shelf status")
	},
	"cli.commands.12": func(at []steps.Step) bool {
		return at[2].Exit == 2 && strings.Contains(string(at[2].Stderr), "usage:")
	},
	"cli.commands.14": func(at []steps.Step) bool {
		out := string(at[2].Stdout)
		return strings.HasPrefix(out, "shelf keep\n") && strings.Contains(out, "nothing written") && strings.HasSuffix(out, "done\n")
	},
	"cli.commands.18": func(at []steps.Step) bool {
		return strings.HasPrefix(string(at[2].Stdout), "why: ") && strings.Contains(string(at[4].Stdout), "\ncheck it yourself: ")
	},
	"cli.config.6": func(at []steps.Step) bool {
		return at[2].Exit != 0 && strings.Contains(string(at[2].Stderr), "spelled colour")
	},
	"cli.environment.1": plain,
	"cli.environment.2": func(at []steps.Step) bool {
		for line := range strings.Lines(string(at[2].Stdout)) {
			if len(strings.TrimSuffix(line, "\n")) > 60 {
				return false
			}
		}
		return len(at[2].Stdout) > 0
	},
	"cli.environment.5": func(at []steps.Step) bool {
		return plain(at) && !strings.Contains(string(at[2].Stdout), "name of the note?")
	},
	"cli.environment.7": plain,
	"cli.environment.8": func(at []steps.Step) bool {
		return at[2].Exit == 5 && strings.Contains(string(at[2].Stderr), "--name")
	},
	"cli.environment.9": plain,
	"cli.errors.1": func(at []steps.Step) bool {
		return at[2].Exit == 2 && len(at[2].Stdout) == 0
	},
	"cli.exit.1": func(at []steps.Step) bool {
		return at[2].Exit == 5 && strings.HasPrefix(string(at[2].Stderr), "refused: ")
	},
	"cli.exit.3": func(at []steps.Step) bool {
		return hasKeys(at[2].Stdout, "version", "commit", "toolchain")
	},
	"cli.look.6": func(at []steps.Step) bool {
		out := slices.Collect(strings.Lines(string(at[2].Stdout)))
		return strings.Count(string(at[2].Stdout), "--apply") == 1 && len(out) > 1 &&
			strings.Contains(out[len(out)-2], "--apply") && out[len(out)-1] == "done\n"
	},
	"cli.look.7": func(at []steps.Step) bool {
		return len(at[2].Stdout) > 0 && !strings.ContainsAny(string(at[2].Stdout), "|+─│") && !strings.Contains(string(at[2].Stdout), "---")
	},
	"cli.output.1": func(at []steps.Step) bool {
		var document map[string]any
		return json.Unmarshal(at[2].Stdout, &document) == nil && document["version"] != nil
	},
	"cli.output.6": func(at []steps.Step) bool {
		return hasKeys(at[2].Stdout, "version", "word", "planned", "next") && hasKeys(at[4].Stdout, "version", "word", "made", "next")
	},
	"cli.output.7": func(at []steps.Step) bool {
		return string(at[4].Stdout) == "wrote shelf.txt\n" && len(at[4].Stderr) > 0
	},
}

// keptAt is the same for the cases beside a rule's first two, whose files are holds-<name>.json and
// breaks-<name>.json. All but line-width-piped run at a terminal.
var keptAt = map[string]struct {
	rule, name string
	kept       func(at []steps.Step) bool
}{
	"banner-once": {"cli.commands.14", "terminal", func(at []steps.Step) bool {
		return shows(at) && !strings.Contains(screen(at), "keeps one note")
	}},
	"color-switches": {"cli.environment.1", "terminal", func(at []steps.Step) bool {
		return shows(at) && !strings.Contains(screen(at), "\x1b[")
	}},
	"narrow-lines": {"cli.environment.2", "terminal", func(at []steps.Step) bool { return shows(at) && within(at, 60) }},
	"line-width":   {"cli.environment.2", "wide", func(at []steps.Step) bool { return shows(at) && within(at, 60) }},
	"line-width-piped": {"cli.environment.2", "columns", func(at []steps.Step) bool {
		return at[2].Terminal == nil && screen(at) != "" && within(at, 96)
	}},
	"piped-no-question": {"cli.environment.5", "terminal", func(at []steps.Step) bool {
		return at[2].Exit == 0 && strings.Contains(screen(at), "name of the note? ") && strings.Contains(screen(at), "ready")
	}},
	"accessible-still": {"cli.environment.7", "terminal", still},
	"ci-still":         {"cli.environment.9", "terminal", still},
}

// screen is what the plain run wrote at its terminal, with its lines ended by "\n" alone.
func screen(at []steps.Step) string { return strings.ReplaceAll(string(at[2].Stdout), "\r\n", "\n") }

// shows is a plain run at a terminal that wrote something.
func shows(at []steps.Step) bool { return at[2].Terminal != nil && screen(at) != "" }

// still is a run that writes over no line.
func still(at []steps.Step) bool { return shows(at) && !strings.Contains(screen(at), "\r") }

// within says that no line is wider than n columns. The fixture's lines are ASCII, and its colours are left out.
func within(at []steps.Step, n int) bool {
	for line := range strings.Lines(screen(at)) {
		if len(strings.TrimSuffix(line, "\n")) > n {
			return false
		}
	}
	return true
}

func TestTheCasesAtATerminalTellTheSidesApart(t *testing.T) {
	for judge, c := range keptAt {
		t.Run(judge, func(t *testing.T) {
			sides := map[string]bool{"holds": true, "breaks": false}
			if judge == "piped-no-question" {
				// this judge fails a piped run that asks, which breaks.json is; the terminal half has only to ask
				delete(sides, "breaks")
			}
			for side, want := range sides {
				at := sideOf(t, c.rule, side+"-"+c.name)
				if got := c.kept(at); got != want {
					t.Errorf("%s: the rule reads as kept: %v, want %v\n%d %q", side, got, want, at[2].Exit, at[2].Stdout)
				}
			}
		})
	}
}

// hasKeys says that out is one JSON object that holds each of the keys.
func hasKeys(out []byte, keys ...string) bool {
	var document map[string]any
	if json.Unmarshal(out, &document) != nil {
		return false
	}
	return !slices.ContainsFunc(keys, func(key string) bool { return document[key] == nil })
}

// plain is output with no escape byte and no redrawn line.
func plain(at []steps.Step) bool {
	out := string(at[2].Stdout) + string(at[2].Stderr)
	return out != "" && !strings.ContainsAny(out, "\x1b\r")
}

// The bad side of cli.environment.5 is red by its colour too, so its question is held by name.
func TestTheBreakingPipedRunAsks(t *testing.T) {
	if at := sideOf(t, "cli.environment.5", "breaks"); !strings.Contains(screen(at), "name of the note? ") {
		t.Errorf("the piped run wrote %q, want the question", at[2].Stdout)
	}
}

func TestTheCasesOfARuleTellItsSidesApart(t *testing.T) {
	for rule, kept := range keptBy {
		t.Run(rule, func(t *testing.T) {
			for side, want := range map[string]bool{"holds": true, "breaks": false} {
				at := sideOf(t, rule, side)
				if got := kept(at); got != want {
					t.Errorf("%s: the rule reads as kept: %v, want %v\n%d %q %q", side, got, want, at[2].Exit, at[2].Stdout, at[2].Stderr)
				}
			}
		})
	}
}
