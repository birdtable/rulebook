package main

import "os"

func main() {
	_, _ = os.Stdout.WriteString("\x1b[31mfailed\x1b[0m\n")
}
