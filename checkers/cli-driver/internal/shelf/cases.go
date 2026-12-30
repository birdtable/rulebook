package main

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
)

// The faults of the settings commands, each the breaking side of one rule's cases in testdata/cases.
const (
	ignoresUnknown     = "settings-ignore-unknown"
	defaultsUnreadable = "settings-default-unreadable"
	trustsWritable     = "settings-trust-writable"
)

// settings reads the config file and says the colour in force. A missing file means the default.
func settings(fault string) error {
	path := filepath.Join(os.Getenv("XDG_CONFIG_HOME"), "shelf", "config")
	info, err := os.Stat(path)
	if errors.Is(err, fs.ErrNotExist) {
		fmt.Println("colour: auto")
		return nil
	}
	if err != nil {
		return err
	}
	if info.Mode().Perm()&0o022 != 0 && fault != trustsWritable {
		return fmt.Errorf("%s can be written by others: chmod go-w %s", path, path)
	}
	text, err := os.ReadFile(path)
	if err != nil {
		if fault != defaultsUnreadable {
			return err
		}
		text = nil
	}
	colour := "auto"
	for line := range strings.Lines(string(text)) {
		key, value, _ := strings.Cut(strings.TrimSpace(line), " = ")
		switch {
		case key == "colour":
			colour = value
		case fault != ignoresUnknown:
			return fmt.Errorf("%s: unknown key %q", path, key)
		}
	}
	fmt.Println("colour:", colour)
	return nil
}

// drop removes the note. With nothing to remove its goal holds already, which the strict form takes for a failure.
func drop(apply, strict bool) error {
	if !apply {
		fmt.Println("would remove the note")
		return nil
	}
	err := os.Remove("shelf.txt")
	if errors.Is(err, fs.ErrNotExist) && !strict {
		fmt.Println("nothing to remove")
		return nil
	}
	if err != nil {
		return err
	}
	fmt.Println("removed the note")
	return nil
}

// mark adds a line that says the note was read, once, or with again each time it is run.
func mark(apply, again bool) error {
	text, err := os.ReadFile("shelf.txt")
	if err != nil {
		return err
	}
	if !again && strings.Contains(string(text), "read\n") {
		fmt.Println("nothing to do")
		return nil
	}
	if !apply {
		fmt.Println("would mark the note")
		return nil
	}
	if err := os.WriteFile("shelf.txt", append(text, "read\n"...), 0o600); err != nil {
		return err
	}
	fmt.Println("marked the note")
	return nil
}
