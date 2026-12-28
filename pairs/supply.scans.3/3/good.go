package main

import (
	"fmt"
	"os"
)

func run(args []string) error {
	root, err := os.OpenRoot(".")
	if err != nil {
		return err
	}
	defer root.Close()
	data, err := root.ReadFile(args[0])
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
