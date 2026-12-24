package main

import "flag"

var _ = flag.String("buyer-name", "", "whose orders")

func main() { flag.Parse() }
