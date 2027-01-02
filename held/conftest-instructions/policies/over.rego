folder(p) := "." if regex.match(`^(\./)?(AGENTS|CLAUDE)\.md$`, p)

folder(p) := regex.replace(trim_prefix(p, "./"), `/(AGENTS|CLAUDE)\.md$`, "") if {
	not regex.match(`^(\./)?(AGENTS|CLAUDE)\.md$`, p)
}

folders contains folder(c.path) if some c in instructions

size(c) := count(c.contents)

# A file with a NUL byte has no text to count, so it counts as over.
size(c) := 1000000000 if c.binary

total(f) := sum([size(c) | some c in instructions; folder(c.path) == f])

allowed(f) := exceptions[f].limit

allowed(f) := limit if not exceptions[f]

deny contains {"msg": sprintf("%s: AGENTS.md and CLAUDE.md hold %d characters together, over %d (agents.instructions.8)", [f, total(f), allowed(f)]), "file": c.path} if {
	some f in folders
	total(f) > allowed(f)
	some c in instructions
	folder(c.path) == f
}
