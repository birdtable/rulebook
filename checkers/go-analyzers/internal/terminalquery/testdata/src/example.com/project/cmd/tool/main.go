// Package main asks outside the render packages.
package main

import (
	"os"
	"time"

	"example.com/project/internal/ui"
	"github.com/muesli/termenv"
)

const query = "\x1b]11;?\x07" // want `this text asks the terminal outside the render packages`

// A text that asks nothing.
const red = "\x1b[31m"

var held = []byte("\x1b[c") // want `this text asks the terminal outside the render packages`

var dark = termenv.HasDarkBackground() // want `termenv\.HasDarkBackground asks the terminal outside the render packages`

func main() {
	os.Stdout.WriteString(red)
	os.Stdout.WriteString(query)           // want `this text asks the terminal and may wait for ever`
	os.Stdout.WriteString(ui.Position)     // want `this text asks the terminal outside the render packages` `this text asks the terminal and may wait for ever`
	os.Stdout.WriteString("\x1b" + "[18t") // want `this text asks the terminal outside the render packages` `this text asks the terminal and may wait for ever`
}

func bounded() {
	os.Stdin.SetReadDeadline(time.Now().Add(time.Second))
	os.Stdout.WriteString("\x1b[>c") // want `this text asks the terminal outside the render packages`
}

func marked() {
	//rulebook:allow cli.environment.3 the doctor command prints what the terminal answers, and the user ends it
	os.Stdout.WriteString("\x1b[6n")
}
