// Package ui draws the terminal output.
package ui

import (
	"os"
	"time"
)

// Renderer draws on a terminal.
type Renderer struct{ tty *os.File }

// background asks while a frame is drawn, and waits a fifth of a second at most.
func (r *Renderer) background() string {
	if r.tty.SetReadDeadline(time.Now().Add(200*time.Millisecond)) != nil {
		return ""
	}
	_, _ = r.tty.WriteString("\x1b]11;?\x07")
	answer := make([]byte, 64)
	n, _ := r.tty.Read(answer)
	return string(answer[:n])
}

// Title is a line in a colour that the background carries.
func (r *Renderer) Title(text string) string { return r.background() + text }
