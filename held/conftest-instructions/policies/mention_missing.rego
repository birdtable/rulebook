setting := "mentions"

listed := config.mentions

deny contains {"msg": sprintf("%s does not hold %q (agents.instructions.9)", [f.path, w]), "file": f.path} if {
	is_object(listed)
	some name, want in listed
	names[name]
	texts(want)
	some c in configs
	some f in items
	f.path == beside(c.path, name)
	not f.binary
	text := replace(f.contents, "\r", "")
	some w in want
	not contains(text, w)
}
