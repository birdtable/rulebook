package main

import (
	"os"

	"example.com/app/internal/exit"
)

func main() {
	os.Exit(exit.Usage)
}

func stop() {
	os.Exit(run())
}

const statusOK = 200

func done() {
	os.Exit(0)
}
