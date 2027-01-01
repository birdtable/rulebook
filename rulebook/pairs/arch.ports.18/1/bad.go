package cli

// Menu is what a person can run.
func Menu(host string) []string {
	if host == "linux" {
		return []string{"services"}
	}
	return nil
}
