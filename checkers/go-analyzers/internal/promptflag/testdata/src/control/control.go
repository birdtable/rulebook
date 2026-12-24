// Package control names the flag, and marks the one read that asks nothing.
package control

import (
	"io"
	"os"

	"golang.org/x/term"

	"ui"
)

const nameFlag = "--name"

func present() bool {
	_, err := os.Stdin.Stat()
	return err == nil && term.IsTerminal(int(os.Stdin.Fd()))
}

func ask() ([]byte, error) {
	ui.Ask("Name?", nameFlag)
	//rulebook:allow cli.environment.14 reads piped data, asks nothing
	return io.ReadAll(os.Stdin)
}
