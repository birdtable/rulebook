// Command count prints how many lines the named file has.
package main

import (
	"bytes"
	"errors"
	"fmt"
	"io"
	"os"
)

func run(args []string, out io.Writer) (failed error) {
	if len(args) != 1 {
		return errors.New("usage: count <file>")
	}
	// the files of the folder it is started in, and none outside it
	root, err := os.OpenRoot(".")
	if err != nil {
		return fmt.Errorf("open the folder: %w", err)
	}
	defer func() {
		if closed := root.Close(); closed != nil {
			failed = errors.Join(failed, fmt.Errorf("close the folder: %w", closed))
		}
	}()
	text, err := root.ReadFile(args[0])
	if err != nil {
		return fmt.Errorf("read the file: %w", err)
	}
	if _, err := fmt.Fprintln(out, bytes.Count(text, []byte("\n"))); err != nil {
		return fmt.Errorf("print the count: %w", err)
	}
	return nil
}

func main() {
	if err := run(os.Args[1:], os.Stdout); err != nil {
		_, _ = fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
