// Package ui draws the terminal output.
package ui

import "os"

// Background is the terminal's background colour.
var Background = ask() // at start-up

// ask waits for ever where the terminal never answers.
func ask() string {
	_, _ = os.Stdout.WriteString("\x1b]11;?\x07")
	answer := make([]byte, 64)
	n, _ := os.Stdin.Read(answer)
	return string(answer[:n])
}
