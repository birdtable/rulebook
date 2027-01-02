wanted := list if {
	list := config.headings
	count(list) > 0
	every h in list {
		is_string(h)
	}
}

agents contains c if {
	some c in items
	regex.match(`(^|/)AGENTS\.md$`, c.path)
}
