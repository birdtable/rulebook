package main

import "example.com/ledger/listener"

func main() {
	_, _ = listener.Loopback(8080)
}
