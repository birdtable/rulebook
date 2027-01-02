# A fence runs to its closing line, or to the file's end. The longer fences stand first, so that one of four signs
# is not closed by a line of three inside it.
fence := concat("", [
	`(?ms)^ {0,3}(?:`,
	"````.*?(?:^ {0,3}````[`]*[ \\t]*$|\\z)|",
	"~~~~.*?(?:^ {0,3}~~~~~*[ \\t]*$|\\z)|",
	"```.*?(?:^ {0,3}```[ \\t]*$|\\z)|",
	"~~~.*?(?:^ {0,3}~~~[ \\t]*$|\\z))",
])

lines(text) := {l | some l in split(regex.replace(replace(text, "\r", ""), fence, ""), "\n")}

has_line(c, h) if h in lines(c.contents)

deny contains {"msg": sprintf("%s: no line %q (agents.instructions.9)", [c.path, h]), "file": c.path} if {
	some c in agents
	some h in wanted
	not has_line(c, h)
}
