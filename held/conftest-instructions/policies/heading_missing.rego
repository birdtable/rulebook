has_line(c, h) if h in lines(c.contents)

deny contains {"msg": sprintf("%s: no line %q (agents.instructions.9)", [c.path, h]), "file": c.path} if {
	some c in agents
	some h in wanted
	not has_line(c, h)
}
