package main

import (
	"os"

	"example.test/pair/internal/ui"
)

func main() {
	_, _ = os.Stdout.WriteString(ui.Danger("failed") + "\n")
}
