# The files the entry names arrive as one document of their text.
items contains item if {
	some d in input
	regex.match(`^([A-Za-z]:)?/.*/gragas-text\.json$`, d.path)
	item := d.contents
}

# The project states its number and its headings in one file:
# {"characters": 12000, "headings": ["## Setup commands"], "exceptions": {".": {"limit": 14000,
#   "owner": "docs", "reason": "split in progress", "until": "2027-03-01"}}}
configs contains c if {
	some c in items
	regex.match(`(^|/)agents-instructions\.json$`, c.path)
}

config := json.unmarshal(c.contents) if {
	count(configs) == 1
	some c in configs
}

instructions contains c if {
	some c in items
	regex.match(`(^|/)(AGENTS|CLAUDE)\.md$`, c.path)
}

about contains c.path if some c in instructions

about contains c.path if some c in configs
