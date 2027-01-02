package view

import "fmt"

func powerText(watts float64) string {
	return fmt.Sprintf("%.2f W", watts)
}
