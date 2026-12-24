package main

import "flag"

// The program registers --json itself.
var asJSON = flag.Bool("json", false, "print JSON")

func main() {
	flag.Parse()
	_ = *asJSON
}
