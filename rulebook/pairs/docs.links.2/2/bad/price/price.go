package price

// Total adds the lines, as go.errors.9 asks.
func Total(lines []int) int {
	sum := 0
	for _, l := range lines {
		sum += l
	}
	return sum
}
