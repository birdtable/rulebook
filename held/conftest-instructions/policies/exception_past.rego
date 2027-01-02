deny contains {"msg": sprintf("exception for %q: its last day was %s (agents.instructions.8)", [f, e.until]), "file": c.path} if {
	some f, e in exceptions
	real(e.until)
	today > e.until
	some c in configs
}
