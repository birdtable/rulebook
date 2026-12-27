package view

func rows(total float64, parts []Part) []Row {
	scale := total / sum(parts)
	var out []Row
	for _, p := range parts {
		out = append(out, Row{p.Name, fmt.Sprintf("%.4f W", p.Watts*scale)})
	}
	return out
}
