# A marked project with none of the files is judged on its pin file, so that it is not silent.
pins contains c.path if {
	some c in items
	regex.match(`(^|/)\.gragas/pin\.json$`, c.path)
}

deny contains {"msg": "no one agents-instructions.json states a limit of characters (agents.instructions.8)", "file": p} if {
	not limit
	some p in about
}

deny contains {"msg": "no agents-instructions.json, AGENTS.md or CLAUDE.md in a project marked instruction-budget (agents.instructions.8)", "file": p} if {
	count(about) == 0
	some p in pins
}
