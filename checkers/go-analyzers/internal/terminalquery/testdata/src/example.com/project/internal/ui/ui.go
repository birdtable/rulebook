// Package ui is the render package.
package ui

import (
	"context"
	"os"
	"time"

	"github.com/AlecAivazis/survey/v2/terminal"
	"github.com/muesli/termenv"
	"golang.org/x/sys/unix"
)

// Position only holds a question.
const Position = "\x1b[6n"

var background = []byte("\x1b]11;?\x07")

var dark = termenv.HasDarkBackground() // want `termenv\.HasDarkBackground asks the terminal at start-up`

var asked = ask(Position) // want `this text asks the terminal and may wait for ever` `this text asks the terminal at start-up`

var through = helper() // want `helper asks the terminal at start-up`

var now = func() bool { return termenv.HasDarkBackground() }() // want `termenv\.HasDarkBackground asks the terminal at start-up`

// Neither asks yet.
var asker = termenv.HasDarkBackground
var later = func() bool { return termenv.HasDarkBackground() }

var laterForEver = func() string { return ask(Position) } // want `this text asks the terminal and may wait for ever`

func init() {
	_ = helper() // want `helper asks the terminal at start-up`
	hook = func() { _ = termenv.HasDarkBackground() }
}

var hook func()

func helper() bool { return inner() }

func inner() bool { return new(termenv.Output).HasDarkBackground() }

func ask(question string) string {
	os.Stdout.WriteString(question)
	return ""
}

// Variable asks with the variable's text.
func Variable() { os.Stdout.Write(background) } // want `background asks the terminal and may wait for ever`

// Held calls the library through a variable, and the library ends the wait.
func Held() bool { return asker() }

// Cursor waits for as long as the library does.
func Cursor() { _, _ = new(terminal.Cursor).Location() } // want `terminal\.Location asks the terminal and may wait for ever`

func cursorInTime() {
	select {
	case <-place():
	case <-time.After(time.Second):
	}
}

func place() chan int {
	out := make(chan int, 1)
	go func() {
		at, _ := new(terminal.Cursor).Location()
		out <- at
	}()
	return out
}

// Exported may be called with no limit from anywhere.
func Exported() { os.Stdout.Write(background) } // want `background asks the terminal and may wait for ever`

func callsExported(ctx context.Context) {
	ctx, cancel := context.WithTimeout(ctx, time.Second)
	defer cancel()
	Exported()
}

func mixed() { os.Stdout.Write(background) } // want `background asks the terminal and may wait for ever`

func callsMixed() {
	os.Stdin.SetDeadline(time.Now().Add(time.Second))
	mixed()
}

func callsMixedForEver() { mixed() }

// Deadline sets one before the read.
func Deadline() {
	os.Stdin.SetReadDeadline(time.Now().Add(time.Second))
	os.Stdout.Write(background)
}

// Cleared takes the deadline away.
func Cleared() {
	os.Stdin.SetReadDeadline(time.Time{})
	os.Stdout.Write(background) // want `background asks the terminal and may wait for ever`
}

// Until has a deadline on its context.
func Until(ctx context.Context) {
	ctx, cancel := context.WithDeadline(ctx, time.Now().Add(time.Second))
	defer cancel()
	os.Stdout.Write(background)
}

// Passed trusts a context that may have no end.
func Passed(ctx context.Context) {
	os.Stdout.Write(background) // want `background asks the terminal and may wait for ever`
}

// Polled polls with a timeout.
func Polled() {
	os.Stdout.Write(background)
	unix.Poll(nil, 100)
}

// PolledForEver polls with none.
func PolledForEver() {
	os.Stdout.Write(background) // want `background asks the terminal and may wait for ever`
	unix.Poll(nil, -1)
}

// Handed gives the wait to a function that takes a duration.
func Handed() { readWithin(background, time.Second) }

// HandedNone gives it none.
func HandedNone() { readWithin(background, 0) } // want `background asks the terminal and may wait for ever`

func readWithin(question []byte, limit time.Duration) {}

// Slept waits before it reads, which ends nothing.
func Slept() {
	os.Stdout.Write(background) // want `background asks the terminal and may wait for ever`
	time.Sleep(time.Second)
}

// Twice sets one limit for all that is asked below it.
func Twice() {
	os.Stdin.SetDeadline(time.Now().Add(time.Second))
	asksTwice()
}

func asksTwice() {
	askedTwice()
	askedTwice()
}

func askedTwice() { os.Stdout.Write(background) }

// ByTwo sets one limit for two helpers that ask through a third.
func ByTwo() {
	os.Stdin.SetDeadline(time.Now().Add(time.Second))
	callsTwo()
}

func callsTwo() {
	first()
	second()
}

func first() { askedByTwo() }

func second() { askedByTwo() }

func askedByTwo() { os.Stdout.Write(background) }

// OneLimited sets a limit for what OneNot calls with none.
func OneLimited() {
	os.Stdin.SetDeadline(time.Now().Add(time.Second))
	sharedTwice()
}

func OneNot() { sharedTwice() }

func sharedTwice() {
	askedShared()
	askedShared()
}

func askedShared() { os.Stdout.Write(background) } // want `background asks the terminal and may wait for ever`
