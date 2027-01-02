limit := n if {
	n := config.characters
	is_number(n)
	n > 0
}

exceptions[f] := e if some f, e in config.exceptions
