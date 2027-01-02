deny contains {"msg": "no one agents-instructions.json states a limit of characters (agents.instructions.8)", "file": p} if {
	not limit
	some p in about
}
