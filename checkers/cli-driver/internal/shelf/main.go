// Command shelf is the program the driver's own tests run: one command of each kind a case may meet. Without --apply
// a command says what it would do, and with it does it.
package main

import (
	"bytes"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"golang.org/x/term"
)

func main() {
	args := os.Args[1:]
	rule, bad, named, err := behaviour()
	if named {
		code := 0
		if err == nil {
			code, err = keeps(rule, bad, args)
		}
		if err != nil {
			fmt.Fprintln(os.Stderr, "shelf:", err)
			code = 3
		}
		os.Exit(code)
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, "shelf:", err)
		os.Exit(3)
	}
	apply := len(args) == 2 && args[1] == "--apply"
	if len(args) != 1 && !apply {
		fmt.Fprintln(os.Stderr, "usage: shelf <command> [--apply]")
		os.Exit(64)
	}
	if err = run(args[0], apply); err != nil {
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
	case "config": // the mode of the config file, which it does not read
		info, err := os.Stat(filepath.Join(os.Getenv("XDG_CONFIG_HOME"), "shelf"))
		if err != nil {
			return err
		}
		fmt.Printf("%o\n", info.Mode().Perm())
		return nil
	case "settings", ignoresUnknown, defaultsUnreadable, trustsWritable:
		return settings(command)
	case "drop", "drop-strict":
		return drop(apply, command == "drop-strict")
	case "mark", "mark-again":
		return mark(apply, command == "mark-again")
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
	case "seal": // --apply leaves a folder nobody can write to, with a link that leads out of it
		return seal(apply)
	case "leave": // exits without waiting for the process it started
		self, err := os.Executable()
		if err != nil {
			return err
		}
		return exec.Command(self, "hang").Start()
	case "flood": // writes one byte more than an output may hold
		_, err := os.Stdout.Write(make([]byte, 16<<20+1))
		return err
	case "size": // the size of the terminal it writes to
		cols, rows, err := term.GetSize(int(os.Stdout.Fd()))
		if err != nil {
			return err
		}
		fmt.Println(cols, "by", rows)
		return nil
	case "tty": // whether it has a controlling terminal
		tty, err := os.OpenFile("/dev/tty", os.O_RDWR, 0)
		if err != nil {
			fmt.Println("/dev/tty does not open")
			return nil
		}
		fmt.Println("/dev/tty opens")
		return tty.Close()
	case "session": // its own id and its session's, as Linux states them
		stat, err := os.ReadFile("/proc/self/stat")
		if err != nil {
			return err
		}
		// the fields after the name in brackets are the state, the parent, the group and the session
		fields := strings.Fields(string(stat[bytes.LastIndexByte(stat, ')')+1:]))
		fmt.Println(os.Getpid(), fields[3])
		return nil
	case "leave-holding": // as leave, and the process it started holds its output
		self, err := os.Executable()
		if err != nil {
			return err
		}
		child := exec.Command(self, "hang")
		child.Stdout = os.Stdout
		return child.Start()
	case "die": // ends with no exit code
		self, err := os.FindProcess(os.Getpid())
		if err != nil {
			return err
		}
		if err := self.Kill(); err != nil {
			return err
		}
		time.Sleep(time.Hour)
		return nil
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

// seal writes the note into a folder of its own, where there is none, and closes the folder.
func seal(apply bool) error {
	if !apply {
		fmt.Println("would write a note")
		return nil
	}
	err := os.Mkdir("box", 0o700)
	if errors.Is(err, fs.ErrExist) {
		fmt.Println("nothing to do")
		return nil
	}
	if err := errors.Join(err, os.Symlink("/", filepath.Join("box", "root")), add(filepath.Join("box", "shelf.txt"), true)); err != nil {
		return err
	}
	return os.Chmod("box", 0o500)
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
