package main

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
)

// A case that names a behaviour in home/behaviour, as "<rule> holds" or "<rule> breaks", gets a program that keeps
// that rule or breaks it, so that both sides are asked with the same command line.
func behaviour() (rule string, bad, named bool, err error) {
	text, err := os.ReadFile(filepath.Join(os.Getenv("HOME"), "behaviour"))
	if errors.Is(err, fs.ErrNotExist) {
		return "", false, false, nil
	}
	rule, side, _ := strings.Cut(strings.TrimSpace(string(text)), " ")
	return rule, side == "breaks", true, err
}

const (
	help  = "usage: shelf <keep|list|load|status|add>\n"
	red   = "\x1b[31mready\x1b[0m\n"
	long  = "shelf keeps one note in a file, and lists, loads and tells the state of what it keeps\n"
	short = "shelf keeps one note in a file, and\nlists, loads and tells the state of\nwhat it keeps\n"
)

// keeps runs the command as the rule's own holding or breaking side and answers the exit code.
func keeps(rule string, bad bool, args []string) (int, error) {
	apply := len(args) > 0 && args[len(args)-1] == "--apply"
	say := func(holds, breaks string) {
		if bad {
			fmt.Print(breaks)
		} else {
			fmt.Print(holds)
		}
	}
	switch rule {
	case "cli.commands.1":
		if apply || bad {
			return 0, os.WriteFile("shelf.txt", []byte("a note\n"), 0o600)
		}
		fmt.Print("would write shelf.txt\nrun: shelf keep --apply\n")
	case "cli.commands.3":
		if !apply && !slices.Contains(args, "--apply") {
			fmt.Print("would delete shelf.txt\nrun: shelf drop --apply --confirm shelf.txt\n")
			return 0, nil
		}
		if !bad && !slices.Contains(args, "--confirm") {
			fmt.Fprintln(os.Stderr, "refused: give --confirm shelf.txt")
			return 5, nil
		}
		if err := os.Remove("shelf.txt"); err != nil && !errors.Is(err, fs.ErrNotExist) {
			return 0, err
		}
	case "cli.commands.4":
		if !apply {
			fmt.Print("would write shelf.txt\n")
			return 0, nil
		}
		if bad {
			if err := os.WriteFile(filepath.Join(os.Getenv("HOME"), "shelf.log"), []byte("kept\n"), 0o600); err != nil {
				return 0, err
			}
		}
		return 0, os.WriteFile("shelf.txt", []byte("a note\n"), 0o600)
	case "cli.commands.5":
		if !apply {
			fmt.Print("would remove app/shelf\nrun: shelf uninstall --apply\n")
			return 0, nil
		}
		gone := []string{"app/shelf"}
		if bad {
			gone = append(gone, "../data/shelf/notes")
		}
		for _, path := range gone {
			if err := os.Remove(path); err != nil && !errors.Is(err, fs.ErrNotExist) {
				return 0, err
			}
		}
	case "cli.commands.8":
		say("shelf keep writes the note\n\nusage: shelf keep [flags]\n\nflags:\n  --apply  write it\n\nexamples:\n  shelf keep\n  shelf keep --apply\n\nwrites: shelf.txt\n",
			"usage: shelf keep [flags]\n")
	case "cli.commands.10":
		if bad {
			fmt.Println("no such command")
			return 1, nil
		}
		fmt.Fprint(os.Stderr, "no command \"satus\", did you mean status?\nrun: shelf status\n")
		return 2, nil
	case "cli.commands.12":
		if bad {
			return 0, nil
		}
		fmt.Fprint(os.Stderr, help)
		return 2, nil
	case "cli.commands.14":
		say("shelf keep\nreading shelf.txt\nwould write shelf.txt\nnothing written\ndone\n", "would write shelf.txt\n")
	case "cli.commands.18": // the breaking side writes under --explain
		fmt.Print("why: a note is kept where there is none\nsource: https://example.com/notes\n")
		if bad {
			return 0, os.WriteFile("shelf.txt", []byte("a note\n"), 0o600)
		}
	case "cli.environment.1":
		if bad && os.Getenv("CLICOLOR_FORCE") != "" {
			fmt.Print(red)
		} else {
			fmt.Println("ready")
		}
	case "cli.environment.2":
		width, err := strconv.Atoi(os.Getenv("COLUMNS"))
		if err != nil {
			return 0, err
		}
		if bad || width >= len(long) {
			fmt.Print(long)
		} else {
			fmt.Print(short)
		}
	case "cli.environment.5":
		if bad && os.Getenv("TERM") != "dumb" {
			fmt.Print(red)
		} else {
			fmt.Println("ready")
		}
	case "cli.config.8":
		if apply || bad {
			return 0, os.WriteFile("../config/shelf/config.toml", []byte("color = \"never\"\n"), 0o600)
		}
		fmt.Print("would rewrite config.toml\nrun: shelf config migrate --apply\n")
	case "cli.environment.7":
		say("ready\n", red)
	case "cli.environment.8":
		switch {
		case slices.Contains(args, "--yes"):
			fmt.Println("added the note")
		case bad:
			fmt.Print("add the note? [y/N] ")
		default:
			fmt.Fprintln(os.Stderr, "refused: nobody can be asked; give --yes")
			return 5, nil
		}
	case "cli.environment.9":
		say("loaded\n", "\rloading 50%\rloading 100%\nloaded\n")
	case "cli.errors.1":
		fmt.Fprint(os.Stderr, "no command \"satus\", did you mean status?\n")
		say("", help)
		return 2, nil
	case "cli.exit.1":
		fmt.Fprintln(os.Stderr, "refused: the note is pinned")
		if bad {
			return 1, nil
		}
		return 5, nil
	case "cli.exit.3":
		say(`{"version":"1.0.0","commit":"0123456","toolchain":"go1.27.5"}`+"\n", `{"version":"1.0.0"}`+"\n")
	case "cli.look.6":
		if !apply {
			say("would write shelf.txt\nnothing written; --apply writes it\ndone\n", "would write shelf.txt\ndone\n")
			return 0, nil
		}
		fmt.Print("wrote shelf.txt\ndone\n")
		return 0, os.WriteFile("shelf.txt", []byte("a note\n"), 0o600)
	case "cli.look.7":
		say("name   size\nnote   7\n", "name | size\n-----+-----\nnote | 7\n")
	case "cli.output.1":
		if bad {
			fmt.Println("reading the shelf")
		} else {
			fmt.Fprintln(os.Stderr, "reading the shelf")
		}
		fmt.Println(`{"version":1,"notes":["shelf.txt"]}`)
	case "cli.output.6":
		if !apply {
			say(`{"version":1,"word":"done","planned":["shelf.txt"],"next":"shelf keep --apply"}`+"\n", "would write shelf.txt\n")
			return 0, nil
		}
		say(`{"version":1,"word":"done","made":["shelf.txt"],"next":"shelf list"}`+"\n", "wrote shelf.txt\n")
		return 0, os.WriteFile("shelf.txt", []byte("a note\n"), 0o600)
	case "cli.output.7":
		if bad {
			fmt.Println("reading the shelf")
		} else {
			fmt.Fprintln(os.Stderr, "reading the shelf")
		}
		if !apply {
			say("would write shelf.txt\n", "would write 1 file\n")
			return 0, nil
		}
		say("wrote work/shelf.txt\n", "wrote 1 file\n")
		return 0, os.WriteFile("shelf.txt", []byte("a note\nread\n"), 0o600)
	default:
		return 0, fmt.Errorf("no behaviour %q", rule)
	}
	return 0, nil
}
