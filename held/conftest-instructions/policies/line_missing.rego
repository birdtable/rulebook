setting := "lines"

listed := config.lines

# Whole lines outside code fences, trailing blanks aside.
whole(text) := {trim_right(l, " \t") | some l in lines(text)}

deny contains {"msg": sprintf("%s: no line %q (agents.instructions.9)", [f.path, w]), "file": f.path} if {
	is_object(listed)
	some name, want in listed
	names[name]
	texts(want)
	some c in configs
	some f in items
	f.path == beside(c.path, name)
	not f.binary
	found := whole(f.contents)
	some w in want
	not found[trim_right(w, " \t")]
}
