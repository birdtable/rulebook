package main

import "flag"

var _ = flag.String("customer", "", "whose orders")

func main() { flag.Parse() }
