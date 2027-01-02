# A list is keyed by the name of a file beside agents-instructions.json, and holds texts.
names := {"AGENTS.md", "CLAUDE.md"}

texts(v) if {
	is_array(v)
	every t in v {
		is_string(t)
	}
}

beside(p, name) := concat("", [trim_suffix(p, "agents-instructions.json"), name])

readable(p) if {
	some f in items
	f.path == p
	not f.binary
}

deny contains {"msg": sprintf("%s is not an object of lists by file name (agents.instructions.9)", [setting]), "file": c.path} if {
	v := listed
	not is_object(v)
	some c in configs
}

deny contains {"msg": sprintf("%s names %q: only AGENTS.md and CLAUDE.md are read (agents.instructions.9)", [setting, name]), "file": c.path} if {
	is_object(listed)
	some name, _ in listed
	not names[name]
	some c in configs
}

deny contains {"msg": sprintf("%s of %q is not a list of texts (agents.instructions.9)", [setting, name]), "file": c.path} if {
	is_object(listed)
	some name, want in listed
	not texts(want)
	some c in configs
}

deny contains {"msg": sprintf("%s is listed in %s and is missing or binary (agents.instructions.9)", [name, setting]), "file": c.path} if {
	is_object(listed)
	some name, _ in listed
	names[name]
	some c in configs
	not readable(beside(c.path, name))
}
