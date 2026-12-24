// Package plant asks without naming a flag and reads the terminal itself.
package plant

import (
	"bufio"
	"fmt"
	"os"

	"golang.org/x/term"

	"ui"
)

func ask(flag string) {
	var answer string
	ui.Ask("Name?", "")               // want `name the flag or argument`
	ui.Ask("Name?", flag)             // want `name the flag or argument`
	fmt.Scanln(&answer)               // want `ask through the prompt`
	bufio.NewScanner(os.Stdin).Scan() // want `ask through the prompt`
	fmt.Scan(&answer)                 // want `ask through the prompt`
	fmt.Scanf("%s", &answer)          // want `ask through the prompt`
	term.ReadPassword(0)              // want `ask through the prompt`
	ui.Pick("Which?")                 // want `name the flag or argument`
	ui.Select[int]("How many?", "")   // want `name the flag or argument`
}
