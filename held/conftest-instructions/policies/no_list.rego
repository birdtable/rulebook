judged contains c.path if some c in agents

judged contains c.path if some c in configs

# A marked project with neither of the two is judged on its pin file, so that it is not silent.
pins contains c.path if {
	some c in items
	regex.match(`(^|/)\.gragas/pin\.json$`, c.path)
}

deny contains {"msg": "no one agents-instructions.json lists the headings (agents.instructions.9)", "file": p} if {
	not wanted
	some p in judged
}

deny contains {"msg": "no agents-instructions.json or AGENTS.md in a project marked instruction-headings (agents.instructions.9)", "file": p} if {
	count(judged) == 0
	some p in pins
}
