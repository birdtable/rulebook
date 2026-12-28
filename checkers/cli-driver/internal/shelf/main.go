// Command shelf is the program the driver's own tests run: one command of each kind a case may meet. Without --apply
// a command says what it would do, and with it does it.
package main

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"time"
)

func main() {
	args := os.Args[1:]
	apply := len(args) == 2 && args[1] == "--apply"
	if len(args) != 1 && !apply {
		fmt.Fprintln(os.Stderr, "usage: shelf <command> [--apply]")
		os.Exit(64)
	}
	if err := run(args[0], apply); err != nil {
		fmt.Fprintln(os.Stderr, "shelf:", err)
		os.Exit(3)
	}
}

func run(command string, apply bool) error {
	switch command {
	case "keep": // safe to run twice
		return keep(apply)
	case "append": // the planted bad form: each --apply adds a line
		return add("shelf.txt", apply)
	case "append-home": // the same fault outside the folder it is started in
		home, err := os.UserHomeDir()
		if err != nil {
			return err
		}
		return add(filepath.Join(home, "shelf.txt"), apply)
	case "eager": // the plain run writes already
		return keep(true)
	case "look": // changes nothing, with --apply too
		fmt.Println("the shelf is empty")
		return nil
	case "env":
		vars := os.Environ()
		slices.Sort(vars)
		for _, v := range vars {
			fmt.Println(v)
		}
		return nil
	case "lock": // --apply leaves a file nobody can read
		if err := add("shelf.txt", apply); err != nil || !apply {
			return err
		}
		return os.Chmod("shelf.txt", 0)
	case "hang":
		time.Sleep(time.Hour)
		return nil
	}
	return fmt.Errorf("no command %q", command)
}

// keep writes the note where there is none.
func keep(apply bool) error {
	if !apply {
		fmt.Println("would write a note")
		return nil
	}
	f, err := os.OpenFile("shelf.txt", os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o600)
	if errors.Is(err, fs.ErrExist) {
		fmt.Println("nothing to do")
		return nil
	}
	return write(f, err)
}

// add writes one note more.
func add(path string, apply bool) error {
	if !apply {
		fmt.Println("would write a note")
		return nil
	}
	return write(os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_APPEND, 0o600))
}

func write(f *os.File, err error) error {
	if err != nil {
		return err
	}
	_, err = f.WriteString("a note\n")
	if err := errors.Join(err, f.Close()); err != nil {
		return err
	}
	fmt.Println("wrote a note")
	return nil
}
