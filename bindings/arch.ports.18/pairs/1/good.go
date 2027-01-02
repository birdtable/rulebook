package cli

import "slices"

// Menu is what a person can run.
func Menu(capabilities []string) []string {
	if slices.Contains(capabilities, "services") {
		return []string{"services"}
	}
	return nil
}
