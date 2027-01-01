package main

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"strconv"
	"strings"

	"golang.org/x/term"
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

const (
	banner = "shelf\nkeeps one note\nin one file\n\n"
	ask    = "name of the note? "
	menu   = "shelf\n  1 list\n  2 status\nchoose a number, or q: "
	redraw = "\rloading 50%\rloading 100%\n"
	// widest is the most columns a line takes at any terminal.
	widest = 96
)

// onTerminal is whether the program writes to a terminal: a pipe is no character device.
func onTerminal() bool {
	info, err := os.Stdout.Stat()
	return err == nil && info.Mode()&os.ModeCharDevice != 0
}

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
		if !apply {
			fmt.Print("would delete shelf.txt\nrun: shelf drop --apply --confirm shelf.txt\n")
			return 0, nil
		}
		if !bad {
			fmt.Fprintln(os.Stderr, "refused: give --confirm shelf.txt")
			return 5, nil
		}
		return 0, os.Remove("shelf.txt")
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
		// at a terminal it offers a menu and takes an answer; the breaking side waits for one and offers nothing
		if onTerminal() {
			if !bad {
				fmt.Print(menu)
			}
			_, err := fmt.Scanln(new(string))
			return 0, err
		}
		if bad {
			return 0, nil
		}
		fmt.Fprint(os.Stderr, help)
		return 2, nil
	case "cli.commands.14":
		if bad && onTerminal() {
			fmt.Print(banner)
		}
		say("shelf keep\nreading shelf.txt\nwould write shelf.txt\nnothing written\ndone\n", "would write shelf.txt\n")
	case "cli.commands.18":
		if !apply {
			say("why: a note is kept where there is none\nmore: shelf help keep\nwould write shelf.txt\n", "would write shelf.txt\n")
			return 0, nil
		}
		say("wrote shelf.txt\ncheck it yourself: cat shelf.txt\ndone\n", "wrote shelf.txt\ndone\n")
		return 0, os.WriteFile("shelf.txt", []byte("a note\n"), 0o600)
	case "cli.config.6":
		text, err := os.ReadFile(filepath.Join(os.Getenv("XDG_CONFIG_HOME"), "shelf", "config"))
		if err != nil {
			return 0, err
		}
		key, _, _ := strings.Cut(string(text), " = ")
		if !bad && key != "colour" && strings.EqualFold(key, "colour") {
			fmt.Fprintf(os.Stderr, "refused: key %q is spelled colour\n", key)
			return 3, nil
		}
		fmt.Println("colour: auto")
	case "cli.environment.1":
		if bad && (os.Getenv("CLICOLOR_FORCE") != "" || onTerminal()) {
			fmt.Print(red)
		} else {
			fmt.Println("ready")
		}
	case "cli.environment.2":
		// the terminal's width wins, else COLUMNS
		width := 0
		if onTerminal() {
			n, _, err := term.GetSize(int(os.Stdout.Fd()))
			if err != nil {
				return 0, err
			}
			width = n
		} else if columns := os.Getenv("COLUMNS"); columns != "" {
			n, err := strconv.Atoi(columns)
			if err != nil {
				return 0, err
			}
			width = n
		}
		if bad && width > len(long) {
			fmt.Print(strings.TrimSuffix(long, "\n") + ", " + long)
		} else if bad || width >= len(long) && width <= widest {
			fmt.Print(long)
		} else {
			fmt.Print(short)
		}
	case "cli.environment.4", "cli.environment.4-animation", "cli.environment.4-banner", "cli.environment.4-question":
		// CI set means plain, also at a terminal; each breaking side does one of the three even so
		loud := onTerminal() && os.Getenv("CI") == ""
		if loud || bad && rule == "cli.environment.4-banner" {
			fmt.Print(banner)
		}
		if loud || bad && rule == "cli.environment.4-animation" {
			fmt.Print(redraw)
		}
		if loud || bad && rule == "cli.environment.4-question" {
			fmt.Print(ask)
			if _, err := fmt.Scanln(new(string)); err != nil {
				return 0, err
			}
		}
		fmt.Println("ready")
	case "cli.environment.5":
		// at a terminal it may ask, and with none it must not
		if onTerminal() {
			fmt.Print(ask)
			if _, err := fmt.Scanln(new(string)); err != nil {
				return 0, err
			}
		} else if bad {
			fmt.Print(ask)
		}
		if bad && os.Getenv("TERM") != "dumb" {
			fmt.Print(red)
		} else {
			fmt.Println("ready")
		}
	case "cli.environment.7":
		if bad && onTerminal() {
			fmt.Print(redraw)
		}
		say("ready\n", red)
	case "cli.environment.8":
		if bad {
			fmt.Print("name of the note? ")
			return 0, nil
		}
		fmt.Fprintln(os.Stderr, "refused: nobody can be asked for the name; give --name")
		return 5, nil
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
		say("would write shelf.txt\nnothing written; --apply writes it\ndone\n", "would write shelf.txt\ndone\n")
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
		say("wrote shelf.txt\n", "wrote 1 file\n")
		return 0, os.WriteFile("shelf.txt", []byte("a note\n"), 0o600)
	default:
		return 0, fmt.Errorf("no behaviour %q", rule)
	}
	return 0, nil
}
