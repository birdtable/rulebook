beside(p) if {
	some c in agents
	c.path == regex.replace(p, `agents-instructions\.json$`, "AGENTS.md")
}

deny contains {"msg": "no AGENTS.md beside agents-instructions.json (agents.instructions.9)", "file": c.path} if {
	some c in configs
	not beside(c.path)
}
