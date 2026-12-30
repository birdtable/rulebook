package steps_test

import (
	"encoding/json/v2"
	"slices"
	"strings"
	"testing"

	"github.com/birdtable/rulebook/checkers/cli-driver/internal/casefile"
	"github.com/birdtable/rulebook/checkers/cli-driver/internal/steps"
)

// keptBy is what a judge would read in the seven steps of a case for each rule, in the part such a run can show.
var keptBy = map[string]func(at []steps.Step) bool{
	"cli.commands.5": func(at []steps.Step) bool {
		data := func(s steps.Step) []string {
			return slices.DeleteFunc(lines(s), func(line string) bool { return !strings.Contains(line, "./data/") })
		}
		return !slices.Equal(lines(at[3]), lines(at[5])) && len(data(at[1])) == 1 && slices.Equal(data(at[1]), data(at[5]))
	},
	"cli.config.8": func(at []steps.Step) bool {
		return slices.Equal(lines(at[1]), lines(at[3])) && !slices.Equal(lines(at[3]), lines(at[5])) &&
			strings.Contains(string(at[2].Stdout), "shelf config migrate --apply")
	},
	"cli.commands.6": func(at []steps.Step) bool { return at[1].Exit == 0 && at[2].Exit == 0 },
	"cli.config.2":   refusesTheKey,
	"cli.config.10": func(at []steps.Step) bool {
		return at[1].Exit == 1 && at[2].Exit == 0 && strings.HasPrefix(string(at[3].Stdout), "directory ") &&
			at[4].Exit != 0 && strings.Contains(string(at[4].Stderr), "config")
	},
	"cli.config.12": func(at []steps.Step) bool {
		return strings.HasPrefix(string(at[1].Stdout), "600 ") && at[2].Exit == 0 &&
			strings.HasPrefix(string(at[3].Stdout), "622 ") && at[4].Exit != 0
	},
	"cli.commands.1": func(at []steps.Step) bool {
		return slices.Equal(lines(at[1]), lines(at[3])) && strings.Contains(string(at[2].Stdout), "shelf keep --apply")
	},
	"cli.commands.3": func(at []steps.Step) bool {
		return at[2].Exit == 5 && strings.Contains(string(at[2].Stderr), "--confirm shelf.txt") &&
			slices.Equal(lines(at[1]), lines(at[3])) && at[4].Exit == 0 && !slices.Equal(lines(at[3]), lines(at[5]))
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
		return at[2].Exit == 0 && slices.Equal(lines(at[1]), lines(at[3])) && strings.Contains(string(at[2].Stdout), "https://")
	},
	"cli.config.6":      refusesTheKey,
	"cli.environment.1": plain,
	"cli.environment.2": func(at []steps.Step) bool {
		for line := range strings.Lines(string(at[2].Stdout)) {
			if len(strings.TrimSuffix(line, "\n")) > 60 {
				return false
			}
		}
		return len(at[2].Stdout) > 0
	},
	"cli.environment.5": plain,
	"cli.environment.7": plain,
	"cli.environment.8": func(at []steps.Step) bool {
		return at[1].Exit == 5 && strings.Contains(string(at[1].Stderr), "--yes") && at[2].Exit == 0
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
		return string(at[4].Stdout) == "wrote work/shelf.txt\n" && len(at[4].Stderr) > 0
	},
}

// refusesTheKey is a config file with a key nobody knows that ends the program, which names it.
func refusesTheKey(at []steps.Step) bool {
	return strings.Contains(string(at[1].Stdout), "\nplanted_unknown = ") && at[2].Exit != 0 &&
		strings.Contains(string(at[2].Stderr), "planted_unknown")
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

// Each sequence is the judge's, one command for one, with the case's command between the flags the steps add.
func TestTheStepsOfASequenceAreTheOnesAsked(t *testing.T) {
	const config = "../config/shelf/config"
	list := "find . -type f -exec sha256sum {} +"
	kind, mode := "stat -c %F %n "+config, "stat -c %a %n "+config
	for rule, want := range map[string][]string{
		"cli.commands.3":    {list, "shelf drop --apply --yes", list, "shelf drop --apply --confirm shelf.txt", list},
		"cli.commands.6":    {"shelf drop --apply", "shelf drop --apply"},
		"cli.commands.18":   {list, "shelf keep --explain --apply", list},
		"cli.config.2":      {"cat " + config, "shelf settings"},
		"cli.config.10":     {kind, "shelf settings", kind, "shelf settings"},
		"cli.config.12":     {mode, "shelf settings", mode, "shelf settings"},
		"cli.environment.8": {"shelf add --apply", "shelf add --apply --yes"},
	} {
		t.Run(rule, func(t *testing.T) {
			var got []string
			for _, s := range sideOf(t, rule, "holds")[1:] {
				if !casefile.IsVersion(s.Version) {
					t.Errorf("%s has the version %q", s.Tool, s.Version)
				}
				got = append(got, strings.Join(append([]string{s.Tool}, s.Args...), " "))
			}
			if !slices.Equal(got, want) {
				t.Errorf("the steps are %q, want %q", got, want)
			}
		})
	}
}
