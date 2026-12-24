package app

import "auth"

func inATest() {
	auth.Require("orders.read")
}
