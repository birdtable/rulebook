package main

import "os"

// forget removes a file and drops what the system answered.
func forget(path string) {
	os.Remove(path)
}

var _ = forget
