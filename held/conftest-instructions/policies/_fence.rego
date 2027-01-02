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
