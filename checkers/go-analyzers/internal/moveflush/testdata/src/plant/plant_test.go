package plant

import "os"

// A test may move with no flush.
func moveInTest() error {
	data, err := os.ReadFile("a")
	if err != nil {
		return err
	}
	if err := os.WriteFile("b", data, 0o600); err != nil {
		return err
	}
	return os.Remove("a")
}
