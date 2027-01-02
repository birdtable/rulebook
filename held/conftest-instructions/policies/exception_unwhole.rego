whole(e) if {
	is_number(e.limit)
	e.limit > limit
	is_string(e.owner)
	e.owner != ""
	is_string(e.reason)
	e.reason != ""
	real(e.until)
}

deny contains {"msg": sprintf("exception for %q: it needs a limit above %d, an owner, a reason and a real last day (agents.instructions.8)", [f, limit]), "file": c.path} if {
	some f, e in exceptions
	limit
	not whole(e)
	some c in configs
}
