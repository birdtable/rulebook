# The date is the run's own, in UTC (today: true). It is taken only by a path from the root of the disk.
dates contains d if {
	some d in input
	regex.match(`^([A-Za-z]:)?/`, d.path)
	endswith(d.path, "/today.json")
}

today := day if {
	count(dates) == 1
	some d in dates
	day := d.contents.today
	real(day)
}
