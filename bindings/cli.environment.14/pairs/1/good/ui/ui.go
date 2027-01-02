// Package ui asks the person's questions.
package ui

// Ask asks question, which the flag named by answers answers.
func Ask(question, answers string) bool { return question != "" && answers != "" }
