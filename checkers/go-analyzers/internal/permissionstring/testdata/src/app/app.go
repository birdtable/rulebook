package app

import (
	"auth"
	"perm"
)

const copied = "orders.read"

func run(asked string) {
	auth.Require(perm.Read)
	auth.Require(asked)
	auth.Require("orders.read") // want `this permission is written by hand`
	auth.Require(copied)        // want `this permission is written by hand`
	auth.Require(string(perm.Read))
	auth.Require(string("orders.read"))         // want `this permission is written by hand`
	auth.RequireAll(perm.Read, "orders.cancel") // want `this permission is written by hand`
	auth.RequireAll([]string{asked}...)
}
