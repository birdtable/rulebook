// Package ui draws the terminal output.
package ui

import "os"

// Renderer draws on a terminal.
type Renderer struct{ tty *os.File }

// background asks while a frame is drawn, and waits for ever where the terminal never answers.
func (r *Renderer) background() string {
	_, _ = r.tty.WriteString("\x1b]11;?\x07")
	answer := make([]byte, 64)
	n, _ := r.tty.Read(answer)
	return string(answer[:n])
}

// Title is a line in a colour that the background carries.
func (r *Renderer) Title(text string) string { return r.background() + text }
