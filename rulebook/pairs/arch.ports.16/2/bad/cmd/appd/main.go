package main

import "example.com/project/internal/backends"

type host struct{}

func (host) Name() string { return "host" }

func main() { backends.Register(host{}) }
