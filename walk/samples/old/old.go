package main

import "os"

// left is code from before the rulebook: its errors were never read, and the
// linter settings the project had did not ask for them.
func left(dir string) {
	os.Chdir(dir)
	os.Setenv("COUNT_DIR", dir)
}

var _ = left
