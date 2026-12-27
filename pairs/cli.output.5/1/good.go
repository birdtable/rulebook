package main

import (
	"flag"

	"example.test/pair/internal/ui"
)

// The shared module registers --json and the other shared flags.
var shared = ui.SharedFlags(flag.CommandLine)

func main() {
	flag.Parse()
	_ = shared.JSON
}
