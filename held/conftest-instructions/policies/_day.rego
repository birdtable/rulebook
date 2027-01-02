real(day) if {
	regex.match(`^\d{4}-\d{2}-\d{2}$`, day)
	time.parse_ns("2006-01-02", day)
}
