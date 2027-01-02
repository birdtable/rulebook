package main

import (
	"net"

	"example.com/ledger/listener"
)

func main() {
	_, _ = listener.Loopback(8080)
}

func local(socket string) {
	_, _ = net.Listen("unix", socket)
	_, _ = net.Listen("tcp", "127.0.0.1:0")
}
