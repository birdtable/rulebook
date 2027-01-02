package setup

import "example.com/p/internal/cli/key"

// Names answers the words of the commands setup speaks of.
func Names() []string {
	return []string{key.New().Name()}
}
