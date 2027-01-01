// Package main is a render package that is a program.
package main

import "github.com/muesli/termenv"

func main() {
	_ = termenv.HasDarkBackground() // want `termenv\.HasDarkBackground asks the terminal at start-up`
	draw()
}

func draw() { _ = termenv.HasDarkBackground() }
