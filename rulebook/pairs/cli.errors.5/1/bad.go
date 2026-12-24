package main

import "os"

func load(path string) []byte {
	data, err := os.ReadFile(path)
	if err != nil {
		panic(err)
	}
	return data
}

func main() {
	_ = load("ledger.txt")
}
