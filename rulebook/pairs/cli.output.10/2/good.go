package view

import "example.com/project/internal/units"

func powerText(watts units.Power) string {
	return units.Text(watts)
}
