deny contains {"msg": "no one agents-instructions.json lists the headings (agents.instructions.9)", "file": c.path} if {
	not wanted
	some c in agents
}
