// Package ui holds the one prompt, which reads the terminal.
package ui

import "fmt"

// Ask asks question, which flag answers without asking.
func Ask(question, flag string) string {
	var answer string
	fmt.Println(question, flag)
	fmt.Scanln(&answer)
	return answer
}

// Confirm takes the flag first.
func Confirm(flag, question string) bool { return false }

// Pick asks with flags that may each answer.
func Pick(question string, flags ...string) {}

// Select asks for one value of T.
func Select[T any](question, flag string) (none T) { return none }
