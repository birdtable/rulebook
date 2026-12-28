package view

func rows(total float64, parts []Part) []Row {
	var out []Row
	for _, p := range parts {
		out = append(out, Row{p.Name, fmt.Sprintf("≈%.0f W", p.Watts)})
	}
	return append(out, Row{"not explained", fmt.Sprintf("%.0f W", total-sum(parts))})
}
