package main

import (
	"fmt"
	"os"
)

func run(args []string) error {
	data, err := os.ReadFile(args[0]) //nolint:gosec // the path is the caller's own command line, and the program runs with the caller's rights
	if err != nil {
		return err
	}
	fmt.Println(len(data))
	return nil
}

func main() {
	if err := run(os.Args[1:]); err != nil {
		os.Exit(1)
	}
}
