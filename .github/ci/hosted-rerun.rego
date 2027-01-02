# The text of every file the entry reads comes as one document, one {"path", "contents"} a file.
migrations contains m if {
	some d in input
	m := d.contents
	regex.match(`(^|/)migrations/([^/]+/)*[^/]+\.sql$`, m.path)
	is_string(m.contents)
}

# Comments out first: a guard written in a comment guards nothing.
code(text) := regex.replace(text, `(?s)/\*.*?\*/|--[^\n]*`, " ")

# The name is the last word of what was found, with or without a quote before it.
last_word(found) := words[count(words) - 1] if words := regex.split(`[\s"]+`, found)

said(m, what) := {"msg": sprintf("__ID__: %s: %s", [trim_prefix(m.path, "./"), what]), "file": trim_prefix(m.path, "./")}

guarded(found) if regex.match(`(?i)\sIF\s+NOT\s+EXISTS\s`, found)

dropped(sql, kind, name) if regex.match(sprintf(`(?i)DROP\s+%s\s+(CONCURRENTLY\s+)?IF\s+EXISTS\s+"?%s\b`, [kind, name]), sql)

deny contains said(m, sprintf("ADD CONSTRAINT %s has no DROP CONSTRAINT IF EXISTS and no conname test", [name])) if {
	some m in migrations
	sql := code(m.contents)
	some found in regex.find_n(`(?i)\bADD\s+CONSTRAINT\s+"?\w+`, sql, -1)
	name := last_word(found)
	not dropped(sql, "CONSTRAINT", name)
	not regex.match(sprintf(`(?i)conname\s*=\s*'%s'`, [name]), sql)
}

deny contains said(m, sprintf("ADD COLUMN %s has no IF NOT EXISTS", [last_word(found)])) if {
	some m in migrations
	sql := code(m.contents)
	some found in regex.find_n(`(?i)\bADD\s+COLUMN\s+(IF\s+NOT\s+EXISTS\s+)?["%]?\w+`, sql, -1)
	not guarded(found)
}

deny contains said(m, sprintf("CREATE INDEX %s has no IF NOT EXISTS and no DROP INDEX IF EXISTS", [name])) if {
	some m in migrations
	sql := code(m.contents)
	some found in regex.find_n(`(?i)\bCREATE\s+(UNIQUE\s+)?INDEX\s+(CONCURRENTLY\s+)?(IF\s+NOT\s+EXISTS\s+)?["%]?\w+`, sql, -1)
	not guarded(found)
	name := last_word(found)
	not dropped(sql, "INDEX", name)
}
