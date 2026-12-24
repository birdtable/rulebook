// Package term stands in for golang.org/x/term.
package term

func IsTerminal(fd int) bool { return false }

func ReadPassword(fd int) ([]byte, error) { return nil, nil }
